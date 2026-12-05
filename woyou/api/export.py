"""离线区域导出：按视野与缩放级别抓取瓦片，打包为 MBTiles zip。"""

from __future__ import annotations

import asyncio
import logging
import math
import re
import shutil
import sqlite3
import time
import uuid
import zipfile
from contextlib import closing
from datetime import UTC, datetime
from pathlib import Path
from typing import Any

import httpx
from fastapi import APIRouter, HTTPException, Request
from fastapi.responses import FileResponse
from pydantic import BaseModel, Field

from ..sources import Source
from ..tiles.cache import TileCache

log = logging.getLogger(__name__)
router = APIRouter(prefix="/api/v1", tags=["export"])

JOB_TTL_SECONDS = 6 * 3600
MAX_ZOOM = 18


class ExportRequest(BaseModel):
    west: float = Field(..., ge=-180, le=180)
    south: float = Field(..., ge=-85, le=85)
    east: float = Field(..., ge=-180, le=180)
    north: float = Field(..., ge=-85, le=85)
    min_zoom: int = Field(8, ge=1, le=18)
    max_zoom: int = Field(12, ge=1, le=18)
    sources: list[str] = Field(default_factory=list, min_length=1, max_length=8)


def _tile_count(source: Source, body: ExportRequest) -> int:
    if not source.cache or source.type == "pmtiles":
        return 0
    top = min(body.max_zoom, source.max_zoom, MAX_ZOOM)
    if top < body.min_zoom:
        return 0
    total = 0
    for z in range(body.min_zoom, top + 1):
        count = 1 << z
        x0 = max(0, min(count - 1, int((body.west + 180) / 360 * count)))
        x1 = max(0, min(count - 1, int((body.east + 180) / 360 * count)))
        lat_n = max(-85.05112878, min(85.05112878, body.north))
        lat_s = max(-85.05112878, min(85.05112878, body.south))
        y0 = max(0, min(count - 1, int((1 - math.asinh(math.tan(math.radians(lat_n))) / math.pi) / 2 * count)))
        y1 = max(0, min(count - 1, int((1 - math.asinh(math.tan(math.radians(lat_s))) / math.pi) / 2 * count)))
        total += (x1 - x0 + 1) * (y1 - y0 + 1)
    return total


def _estimate(request: Request, body: ExportRequest) -> dict[str, Any]:
    if body.south >= body.north or body.west >= body.east:
        raise HTTPException(status_code=400, detail="无效的视野范围")
    registry: dict[str, Source] = request.app.state.registry
    limit = request.app.state.settings.export_max_tiles
    items: list[dict[str, Any]] = []
    for source_id in body.sources:
        source = registry.get(source_id)
        if source is None:
            raise HTTPException(status_code=400, detail=f"未知数据源：{source_id}")
        if source.type == "pmtiles":
            raise HTTPException(status_code=400, detail=f"{source.name} 是本地 PMTiles，无需导出")
        if not source.cache:
            raise HTTPException(status_code=400, detail=f"{source.name} 不允许缓存，不能导出")
        if not source.exportable:
            raise HTTPException(
                status_code=400,
                detail=f"{source.name} 的条款不允许批量下载；如已获授权，可在 sources.yaml 设置 exportable: true",
            )
        count = _tile_count(source, body)
        items.append({"id": source.id, "name": source.name, "tiles": count})
    total = sum(item["tiles"] for item in items)
    return {
        "total": total,
        "max_tiles": limit,
        "too_many": total > limit,
        "sources": items,
        "zooms": [body.min_zoom, body.max_zoom],
    }


def _safe_name(value: str) -> str:
    return re.sub(r"[^a-zA-Z0-9_.@-]", "_", value)


def _write_metadata(path: Path, entries: dict[str, str]) -> None:
    with closing(sqlite3.connect(str(path))) as conn, conn:
        conn.executemany(
            "INSERT OR REPLACE INTO metadata(name, value) VALUES(?, ?)",
            list(entries.items()),
        )


def sweep_export_files(data_dir: Path, ttl: int = JOB_TTL_SECONDS) -> int:
    """清理超过 TTL 的导出目录与 zip；任务只存在内存里，重启后旧文件就是孤儿。"""
    root = Path(data_dir) / "exports"
    if not root.is_dir():
        return 0
    cutoff = time.time() - ttl
    removed = 0
    for path in root.iterdir():
        try:
            if path.stat().st_mtime >= cutoff:
                continue
        except OSError:
            continue
        if path.is_dir():
            shutil.rmtree(path, ignore_errors=True)
        else:
            path.unlink(missing_ok=True)
        removed += 1
    return removed


async def _download_tile(
    app, source: Source, z: int, x: int, y: int
) -> tuple[bytes, str] | None:
    url = source.tile_url(z, x, y)
    headers = {"User-Agent": app.state.settings.user_agent, **source.headers}
    response = await app.state.http.get(url, headers=headers)
    if response.status_code != 200 or not response.content:
        return None
    content_type = (response.headers.get("content-type") or "").split(";")[0].strip()
    if not content_type.startswith("image/") and source.type != "vector":
        content_type = "image/png"
    if source.type == "vector" and not content_type:
        content_type = "application/vnd.mapbox-vector-tile"
    return response.content, content_type or "image/png"


async def _run_job(app, job: dict[str, Any], body: ExportRequest) -> None:
    registry: dict[str, Source] = app.state.registry
    job_dir = Path(job["dir"])
    job_dir.mkdir(parents=True, exist_ok=True)
    caches: dict[str, TileCache] = {}
    try:
        for source_id in body.sources:
            source = registry[source_id]
            cache_path = job_dir / f"{_safe_name(source.id)}.mbtiles"
            cache = await asyncio.to_thread(
                TileCache, cache_path, 8 * 1024 * 1024 * 1024, source.id
            )
            caches[source.id] = cache
            _write_metadata(
                cache_path,
                {
                    "name": source.name,
                    "attribution": source.attribution,
                    "bounds": f"{body.west},{body.south},{body.east},{body.north}",
                    "minzoom": str(body.min_zoom),
                    "maxzoom": str(min(body.max_zoom, source.max_zoom)),
                },
            )

        semaphore = asyncio.Semaphore(6)

        async def fetch(source: Source, z: int, x: int, y: int) -> None:
            if job.get("cancel"):
                return
            async with semaphore:
                if job.get("cancel"):
                    return
                try:
                    result = await _download_tile(app, source, z, x, y)
                    if result is None:
                        job["failed"] += 1
                    else:
                        data, content_type = result
                        await asyncio.to_thread(caches[source.id].put, z, x, y, data, content_type)
                except (httpx.HTTPError, OSError, ValueError):
                    job["failed"] += 1
                finally:
                    job["done"] += 1

        tasks = []
        for source_id in body.sources:
            source = registry[source_id]
            top = min(body.max_zoom, source.max_zoom, MAX_ZOOM)
            for z in range(body.min_zoom, top + 1):
                count = 1 << z
                x0 = max(0, min(count - 1, int((body.west + 180) / 360 * count)))
                x1 = max(0, min(count - 1, int((body.east + 180) / 360 * count)))
                lat_n = max(-85.05112878, min(85.05112878, body.north))
                lat_s = max(-85.05112878, min(85.05112878, body.south))
                y0 = max(0, min(count - 1, int((1 - math.asinh(math.tan(math.radians(lat_n))) / math.pi) / 2 * count)))
                y1 = max(0, min(count - 1, int((1 - math.asinh(math.tan(math.radians(lat_s))) / math.pi) / 2 * count)))
                for x in range(x0, x1 + 1):
                    for y in range(y0, y1 + 1):
                        tasks.append(fetch(source, z, x, y))

        job["total"] = len(tasks)
        await asyncio.gather(*tasks)

        if job.get("cancel"):
            job["status"] = "cancelled"
            job["finished_at"] = time.time()
            shutil.rmtree(job_dir, ignore_errors=True)
            return

        readme = job_dir / "README.txt"
        lines = [
            "卧游 Woyou 离线导出",
            f"生成时间：{datetime.now(UTC).isoformat(timespec='seconds')}",
            f"范围：{body.west}, {body.south}, {body.east}, {body.north}",
            f"缩放：z{body.min_zoom} – z{body.max_zoom}",
            "",
            "数据源与署名：",
        ]
        for source_id in body.sources:
            source = registry[source_id]
            lines.append(f"- {source.name} ({source.id})：{source.attribution or '见数据源页面'}")
        lines.extend(
            [
                "",
                "仅供个人离线浏览，请遵守各数据源的许可与使用条款，不要重新分发。",
                "MBTiles 使用 TMS 行号，可直接被 QGIS / MapLibre / 其他 MBTiles 工具读取。",
            ]
        )
        readme.write_text("\n".join(lines), encoding="utf-8")

        for path in job_dir.glob("*.mbtiles"):
            try:
                conn = sqlite3.connect(str(path))
                conn.execute("PRAGMA wal_checkpoint(TRUNCATE)")
                conn.close()
            except sqlite3.Error:
                pass

        zip_path = job_dir.parent / f"woyou-offline-{job['id']}.zip"
        if job.get("cancel"):
            job["status"] = "cancelled"
            job["finished_at"] = time.time()
            shutil.rmtree(job_dir, ignore_errors=True)
            return
        with zipfile.ZipFile(zip_path, "w", zipfile.ZIP_STORED) as archive:
            for path in sorted(job_dir.glob("*.mbtiles")):
                archive.write(path, arcname=path.name)
            archive.write(readme, arcname="README.txt")
        job["path"] = str(zip_path)
        job["status"] = "done"
        job["finished_at"] = time.time()
    except Exception as exc:
        log.exception("离线导出失败")
        job["status"] = "error"
        job["error"] = str(exc)
        shutil.rmtree(job_dir, ignore_errors=True)


def _public_job(job: dict[str, Any]) -> dict[str, Any]:
    size = 0
    path = job.get("path")
    if path:
        try:
            size = Path(path).stat().st_size
        except OSError:
            size = 0
    return {
        "id": job["id"],
        "status": job["status"],
        "total": job["total"],
        "done": job["done"],
        "failed": job["failed"],
        "sources": job["sources"],
        "zooms": job["zooms"],
        "created_at": job["created_at"],
        "error": job.get("error"),
        "cancelling": bool(job.get("cancel")) and job["status"] == "running",
        "bytes": size,
    }


def _jobs(request: Request) -> dict[str, dict[str, Any]]:
    if not hasattr(request.app.state, "export_jobs"):
        request.app.state.export_jobs = {}
    return request.app.state.export_jobs


def _cleanup_old(request: Request) -> None:
    jobs = _jobs(request)
    now = time.time()
    for job_id, job in list(jobs.items()):
        if now - job["created_at"] > JOB_TTL_SECONDS and job["status"] != "running":
            shutil.rmtree(job["dir"], ignore_errors=True)
            path = job.get("path")
            if path:
                Path(path).unlink(missing_ok=True)
            jobs.pop(job_id, None)


@router.post("/export/estimate")
async def estimate_export(request: Request, body: ExportRequest) -> dict:
    return _estimate(request, body)


@router.post("/export")
async def create_export(request: Request, body: ExportRequest) -> dict:
    result = _estimate(request, body)
    if result["total"] == 0:
        raise HTTPException(status_code=400, detail="当前范围没有可导出的瓦片")
    if result["too_many"]:
        raise HTTPException(
            status_code=400,
            detail=f"瓦片过多（{result['total']}），上限 {result['max_tiles']}；请缩小范围或降低缩放级别",
        )
    _cleanup_old(request)
    job_id = uuid.uuid4().hex[:12]
    settings = request.app.state.settings
    sweep_export_files(settings.data_dir)
    job_dir = Path(settings.data_dir) / "exports" / job_id
    job_dir.mkdir(parents=True, exist_ok=True)
    job = {
        "id": job_id,
        "status": "running",
        "total": result["total"],
        "done": 0,
        "failed": 0,
        "sources": body.sources,
        "zooms": [body.min_zoom, body.max_zoom],
        "created_at": time.time(),
        "dir": str(job_dir),
        "path": None,
        "error": None,
        "cancel": False,
    }
    _jobs(request)[job_id] = job
    asyncio.create_task(_run_job(request.app, job, body))
    return _public_job(job)


@router.get("/export/{job_id}")
async def export_status(request: Request, job_id: str) -> dict:
    job = _jobs(request).get(job_id)
    if job is None:
        raise HTTPException(status_code=404, detail="导出任务不存在")
    return _public_job(job)


@router.post("/export/{job_id}/cancel")
async def cancel_export(request: Request, job_id: str) -> dict:
    job = _jobs(request).get(job_id)
    if job is None:
        raise HTTPException(status_code=404, detail="导出任务不存在")
    if job["status"] == "running":
        job["cancel"] = True
    return _public_job(job)


@router.get("/export/{job_id}/download")
async def export_download(request: Request, job_id: str) -> FileResponse:
    job = _jobs(request).get(job_id)
    if job is None or job["status"] != "done" or not job.get("path"):
        raise HTTPException(status_code=404, detail="导出文件尚未就绪")
    return FileResponse(
        job["path"],
        media_type="application/zip",
        filename=f"woyou-offline-{job_id}.zip",
    )


@router.delete("/export/{job_id}")
async def delete_export(request: Request, job_id: str) -> dict:
    job = _jobs(request).get(job_id)
    if job is None:
        raise HTTPException(status_code=404, detail="导出任务不存在")
    if job["status"] == "running":
        raise HTTPException(status_code=409, detail="导出任务正在运行，请先取消")
    _jobs(request).pop(job_id, None)
    shutil.rmtree(job["dir"], ignore_errors=True)
    if job.get("path"):
        Path(job["path"]).unlink(missing_ok=True)
    return {"deleted": job_id}
