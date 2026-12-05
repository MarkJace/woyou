"""瓦片代理路由：缓存、单飞（single-flight）、健康与指标。"""

from __future__ import annotations

import asyncio
import logging
import time
from dataclasses import dataclass
from pathlib import Path
from typing import Any

import httpx
from fastapi import APIRouter, Request
from fastapi.responses import JSONResponse, Response

from ..sources import Source
from .metrics import TileMetrics
from .pmtiles import PmtilesError, get_archive

log = logging.getLogger(__name__)
router = APIRouter()

MAX_TILE_BYTES = 8 * 1024 * 1024
MAX_ZOOM = 22

# 同一瓦片的并发请求合并成一次上游抓取。键包含事件循环：TestClient 的
# 请求可能跑在不同循环里，跨循环 await 同一个 Task 会报错。
_INFLIGHT: dict[tuple[object, str, int, int, int], asyncio.Task["UpstreamTile"]] = {}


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


@dataclass(slots=True)
class UpstreamTile:
    """一次上游抓取的结果；单飞的所有等待者共享同一份。"""

    status: int
    data: bytes | None = None
    content_type: str = "image/png"
    latency_ms: float = 0.0
    error: str | None = None

    @property
    def ok(self) -> bool:
        return self.status == 200 and self.data is not None


def _record_health(
    health: dict[str, Any] | None,
    source: Source,
    ok: bool,
    latency_ms: float | None,
    error: str | None,
) -> None:
    if health is None:
        return
    health[source.id] = {
        "ok": ok,
        "latency_ms": latency_ms,
        "error": error,
        "checked_at": time.time(),
    }


async def _fetch_upstream(
    client: httpx.AsyncClient,
    source: Source,
    cache: Any,
    z: int,
    x: int,
    y: int,
    user_agent: str,
    health: dict[str, Any] | None,
    metrics: TileMetrics | None,
) -> UpstreamTile:
    started = time.perf_counter()
    try:
        url = source.tile_url(z, x, y)
    except (KeyError, ValueError) as exc:
        log.warning("数据源 %s 的 URL 模板无效：%s", source.id, exc)
        return UpstreamTile(
            status=500,
            latency_ms=(time.perf_counter() - started) * 1000,
            error="数据源 URL 模板无效",
        )

    headers = {"User-Agent": user_agent, **source.headers}
    try:
        upstream = await client.get(url, headers=headers)
    except httpx.HTTPError as exc:
        latency = (time.perf_counter() - started) * 1000
        _record_health(health, source, False, None, str(exc))
        if metrics is not None:
            metrics.record_upstream(False, latency, 0)
        log.info("瓦片请求失败 %s：%s", source.id, exc)
        return UpstreamTile(status=502, latency_ms=latency, error="上游数据源暂时不可用")

    latency = (time.perf_counter() - started) * 1000
    if upstream.status_code != 200 or not upstream.content:
        error = f"HTTP {upstream.status_code}"
        _record_health(health, source, False, round(latency, 1), error)
        if metrics is not None:
            metrics.record_upstream(False, latency, 0)
        return UpstreamTile(status=502, latency_ms=latency, error=error)

    content_type = upstream.headers.get("content-type", "image/png").split(";")[0].strip()
    is_vector = (
        source.type == "vector"
        or "protobuf" in content_type
        or "octet-stream" in content_type
    )
    if not content_type.startswith("image/") and not is_vector:
        content_type = "image/png"

    if source.cache and len(upstream.content) <= MAX_TILE_BYTES:
        try:
            cache.put(z, x, y, upstream.content, content_type)
        except Exception as exc:  # noqa: BLE001 - 缓存失败不应影响瓦片返回
            log.warning("写入缓存失败 %s：%s", source.id, exc)

    _record_health(health, source, True, round(latency, 1), None)
    if metrics is not None:
        metrics.record_upstream(True, latency, len(upstream.content))
    return UpstreamTile(
        status=200,
        data=upstream.content,
        content_type=content_type,
        latency_ms=latency,
    )


async def get_tile_upstream(
    client: httpx.AsyncClient,
    source: Source,
    cache: Any,
    z: int,
    x: int,
    y: int,
    user_agent: str = "Woyou",
    health: dict[str, Any] | None = None,
    metrics: TileMetrics | None = None,
) -> UpstreamTile:
    """按 (source, z, x, y) 合并并发请求，只打一次上游。"""
    loop = asyncio.get_running_loop()
    key = (loop, source.cache_key(), z, x, y)
    task = _INFLIGHT.get(key)
    if task is None:
        task = loop.create_task(
            _fetch_upstream(
                client, source, cache, z, x, y, user_agent, health, metrics
            )
        )
        _INFLIGHT[key] = task

        def _forget(done: asyncio.Task[UpstreamTile]) -> None:
            _INFLIGHT.pop(key, None)
            if done.cancelled():
                return
            # 取一次异常，避免无人等待时 event loop 打印 “exception was never retrieved”。
            done.exception()

        task.add_done_callback(_forget)
    # shield：等待者取消时，底层抓取继续完成，下一个请求仍可复用结果。
    return await asyncio.shield(task)


@router.get("/tiles/{source_id}/{z}/{x}/{y}")
async def get_tile(source_id: str, z: int, x: int, y: int, request: Request) -> Response:
    state = request.app.state
    registry: dict[str, Source] = state.registry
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

    metrics: TileMetrics | None = getattr(state, "tile_metrics", None)
    cache = state.caches.get(source.cache_key())
    hit_started = time.perf_counter()
    cached = cache.get(z, x, y)
    if cached is not None:
        data, content_type = cached
        elapsed = (time.perf_counter() - hit_started) * 1000
        if metrics is not None:
            metrics.record_hit(elapsed, len(data))
        return Response(
            content=data,
            media_type=content_type,
            headers={
                "Cache-Control": "public, max-age=86400",
                "X-Woyou-Cache": "hit",
                "Server-Timing": f"cache;dur={elapsed:.1f}",
            },
        )

    if metrics is not None:
        metrics.record_miss()
    result = await get_tile_upstream(
        state.http,
        source,
        cache,
        z,
        x,
        y,
        state.settings.user_agent,
        state.health,
        metrics,
    )
    if not result.ok:
        return _bad(result.error or "上游数据源暂时不可用", result.status)
    return Response(
        content=result.data,
        media_type=result.content_type,
        headers={
            "Cache-Control": "public, max-age=86400",
            "X-Woyou-Cache": "miss",
            "Server-Timing": f"upstream;dur={result.latency_ms:.1f}",
        },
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
