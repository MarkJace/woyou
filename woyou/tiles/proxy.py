"""瓦片代理路由。"""

from __future__ import annotations

import logging
import time
from pathlib import Path

import httpx
from fastapi import APIRouter, Request
from fastapi.responses import JSONResponse, Response

from ..sources import Source
from .pmtiles import PmtilesError, get_archive

log = logging.getLogger(__name__)
router = APIRouter()

MAX_TILE_BYTES = 8 * 1024 * 1024
MAX_ZOOM = 22


def _bad(message: str, status: int = 400) -> JSONResponse:
    return JSONResponse({"code": status, "message": message}, status_code=status)


def _resolve_pmtiles(source: Source, data_dir: Path) -> Path:
    path = Path(source.path).expanduser()
    if not path.is_absolute():
        path = data_dir / path
    return path.resolve()


async def _serve_pmtiles(request: Request, source: Source, z: int, x: int, y: int) -> Response:
    if not source.path:
        return _bad("PMTiles 数据源缺少 path", 500)
    path = _resolve_pmtiles(source, request.app.state.settings.data_dir)
    if not path.is_file():
        return _bad(f"PMTiles 文件不存在：{path.name}", 404)
    try:
        archive = get_archive(path)
        data = archive.get(z, x, y)
    except (OSError, PmtilesError, ValueError) as exc:
        log.warning("读取 PMTiles 失败 %s：%s", source.id, exc)
        return _bad("PMTiles 文件无法读取", 500)
    if data is None:
        return Response(status_code=204)
    content_type = source.format or ""
    if content_type in {"png", "jpg", "jpeg", "webp", "pbf"}:
        content_type = {
            "png": "image/png",
            "jpg": "image/jpeg",
            "jpeg": "image/jpeg",
            "webp": "image/webp",
            "pbf": "application/vnd.mapbox-vector-tile",
        }[content_type]
    else:
        content_type = archive.content_type
    return Response(
        content=data,
        media_type=content_type,
        headers={"Cache-Control": "public, max-age=604800", "X-Woyou-Cache": "pmtiles"},
    )


@router.get("/tiles/{source_id}/{z}/{x}/{y}")
async def get_tile(source_id: str, z: int, x: int, y: int, request: Request) -> Response:
    registry: dict[str, Source] = request.app.state.registry
    source = registry.get(source_id)
    if source is None:
        return _bad("未知数据源", 404)
    if z < 0 or z > MAX_ZOOM:
        return _bad("缩放级别超出范围", 400)
    if not (0 <= x < (1 << z)) or not (0 <= y < (1 << z)):
        return _bad("瓦片坐标超出范围", 400)
    if z > source.max_zoom:
        return Response(status_code=204)
    if source.type == "pmtiles":
        return await _serve_pmtiles(request, source, z, x, y)

    cache = request.app.state.caches.get(source.cache_key())
    cached = cache.get(z, x, y)
    if cached is not None:
        data, content_type = cached
        return Response(
            content=data,
            media_type=content_type,
            headers={"Cache-Control": "public, max-age=86400", "X-Woyou-Cache": "hit"},
        )

    try:
        url = source.tile_url(z, x, y)
    except (KeyError, ValueError) as exc:
        log.warning("数据源 %s 的 URL 模板无效：%s", source_id, exc)
        return _bad("数据源 URL 模板无效", 500)

    headers = {"User-Agent": request.app.state.settings.user_agent, **source.headers}
    client: httpx.AsyncClient = request.app.state.http
    started = time.perf_counter()
    try:
        upstream = await client.get(url, headers=headers)
    except httpx.HTTPError as exc:
        request.app.state.health[source_id] = {
            "ok": False,
            "latency_ms": None,
            "error": str(exc),
            "checked_at": time.time(),
        }
        log.info("瓦片请求失败 %s：%s", source_id, exc)
        return _bad("上游数据源暂时不可用", 502)

    latency = (time.perf_counter() - started) * 1000
    if upstream.status_code != 200 or not upstream.content:
        request.app.state.health[source_id] = {
            "ok": False,
            "latency_ms": round(latency, 1),
            "error": f"HTTP {upstream.status_code}",
            "checked_at": time.time(),
        }
        return _bad(f"上游返回 {upstream.status_code}", 502)

    content_type = upstream.headers.get("content-type", "image/png").split(";")[0].strip()
    is_vector = source.type == "vector" or "protobuf" in content_type or "octet-stream" in content_type
    if not content_type.startswith("image/") and not is_vector:
        content_type = "image/png"

    if source.cache and len(upstream.content) <= MAX_TILE_BYTES:
        try:
            cache.put(z, x, y, upstream.content, content_type)
        except Exception as exc:  # noqa: BLE001
            log.warning("写入缓存失败 %s：%s", source_id, exc)

    request.app.state.health[source_id] = {
        "ok": True,
        "latency_ms": round(latency, 1),
        "error": None,
        "checked_at": time.time(),
    }
    return Response(
        content=upstream.content,
        media_type=content_type,
        headers={"Cache-Control": "public, max-age=86400", "X-Woyou-Cache": "miss"},
    )


async def probe_source(
    client: httpx.AsyncClient,
    source: Source,
    user_agent: str = "Woyou",
    timeout: float = 5.0,
    data_dir: Path | None = None,
) -> dict:
    started = time.perf_counter()
    if source.type == "pmtiles":
        try:
            path = _resolve_pmtiles(source, data_dir or Path.cwd())
            archive = get_archive(path)
            ok = archive.header.get("version") == 3
            latency = (time.perf_counter() - started) * 1000
            return {
                "id": source.id,
                "ok": ok,
                "latency_ms": round(latency, 1),
                "error": None if ok else "不是 PMTiles v3",
            }
        except (OSError, PmtilesError, ValueError) as exc:
            return {
                "id": source.id,
                "ok": False,
                "latency_ms": None,
                "error": f"{type(exc).__name__}: {exc}".strip(": "),
            }
    try:
        response = await client.get(
            source.tile_url(0, 0, 0),
            headers={"User-Agent": user_agent},
            timeout=timeout,
        )
        latency = (time.perf_counter() - started) * 1000
        ok = response.status_code == 200 and len(response.content) > 0
        return {
            "id": source.id,
            "ok": ok,
            "latency_ms": round(latency, 1),
            "error": None if ok else f"HTTP {response.status_code}",
        }
    except httpx.HTTPError as exc:
        return {
            "id": source.id,
            "ok": False,
            "latency_ms": None,
            "error": f"{type(exc).__name__}: {exc}".strip(": "),
        }
