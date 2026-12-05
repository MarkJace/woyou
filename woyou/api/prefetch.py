"""视口预取：把当前视野附近的瓦片提前拉进本地缓存。

限制：
- 同时只有一个预取任务；新视野会取消旧任务（刚启动的 2 秒内不打断，避免抖动）。
- 每次最多 ``prefetch_max_tiles`` 张，最高 z``prefetch_max_zoom``，并发 4。
- 只处理允许落盘的栅格 / DEM 源；PMTiles 与 ``cache: false`` 的源跳过。
- 总缓存已超预算时不再预取。
"""

from __future__ import annotations

import asyncio
import logging
import math
import time
from dataclasses import dataclass
from typing import Any

from fastapi import APIRouter, HTTPException, Request
from pydantic import BaseModel, Field

from ..sources import Source
from ..tiles.cache import CacheManager
from ..tiles.proxy import get_tile_upstream

log = logging.getLogger(__name__)
router = APIRouter(prefix="/api/v1", tags=["prefetch"])

MAX_SOURCES = 4
PREFETCH_CONCURRENCY = 4
# 配置之外再加一层硬上限，避免误设环境变量导致一次抓取过多瓦片。
HARD_MAX_TILES = 256
HARD_MAX_ZOOM = 18
MIN_LAT = -85.05112878
MAX_LAT = 85.05112878


class PrefetchRequest(BaseModel):
    west: float = Field(..., ge=-180, le=180)
    south: float = Field(..., ge=-85, le=85)
    east: float = Field(..., ge=-180, le=180)
    north: float = Field(..., ge=-85, le=85)
    zoom: float = Field(..., ge=0, le=22)
    sources: list[str] = Field(..., min_length=1, max_length=MAX_SOURCES)
    margin: float = Field(0.2, ge=0, le=0.5)


@dataclass(slots=True)
class TileRef:
    source: Source
    z: int
    x: int
    y: int


def _tile_x(lon: float, count: int) -> int:
    return max(0, min(count - 1, int((lon + 180.0) / 360.0 * count)))


def _tile_y(lat: float, count: int) -> int:
    lat = max(MIN_LAT, min(MAX_LAT, lat))
    value = (1 - math.asinh(math.tan(math.radians(lat))) / math.pi) / 2 * count
    return max(0, min(count - 1, int(value)))


def _plan_source(
    source: Source,
    west: float,
    south: float,
    east: float,
    north: float,
    zoom: float,
    margin: float,
    max_zoom: int,
) -> list[TileRef]:
    """按视野（可外扩）生成候选瓦片，中心优先。"""
    if source.type not in {"raster", "raster-dem"} or not source.cache:
        return []
    z = min(int(math.floor(zoom)), int(source.max_zoom), int(max_zoom))
    if z < 0 or z > 22 or z < int(source.min_zoom):
        return []
    width = east - west
    height = north - south
    if width <= 0 or height <= 0:
        return []

    pad_x = width * margin / 2
    pad_y = height * margin / 2
    west2 = max(-180.0, west - pad_x)
    east2 = min(180.0, east + pad_x)
    south2 = max(MIN_LAT, south - pad_y)
    north2 = min(MAX_LAT, north + pad_y)

    count = 1 << z
    x0, x1 = _tile_x(west2, count), _tile_x(east2, count)
    y0, y1 = _tile_y(north2, count), _tile_y(south2, count)
    if x0 > x1:
        x0, x1 = x1, x0
    if y0 > y1:
        y0, y1 = y1, y0

    center_x = (x0 + x1) / 2
    center_y = (y0 + y1) / 2
    cells = [
        (x, y)
        for x in range(x0, x1 + 1)
        for y in range(y0, y1 + 1)
    ]
    cells.sort(key=lambda cell: (cell[0] - center_x) ** 2 + (cell[1] - center_y) ** 2)
    return [TileRef(source, z, x, y) for x, y in cells]


def _interleave(plans: list[list[TileRef]], limit: int) -> list[TileRef]:
    """多个源轮流取，避免第一个源吃光预算。"""
    picked: list[TileRef] = []
    index = 0
    while len(picked) < limit:
        progressed = False
        for plan in plans:
            if index < len(plan) and len(picked) < limit:
                picked.append(plan[index])
                progressed = True
        if not progressed:
            break
        index += 1
    return picked


def _public_job(job: dict[str, Any]) -> dict[str, Any]:
    return {
        "id": job["id"],
        "status": job["status"],
        "total": job["total"],
        "cached": job["cached"],
        "fetched": job["fetched"],
        "failed": job["failed"],
        "sources": job["sources"],
        "zoom": job["zoom"],
        "started_at": job["started_at"],
        "finished_at": job.get("finished_at"),
        "error": job.get("error"),
    }


async def _run_prefetch(
    state: Any, job: dict[str, Any], candidates: list[TileRef]
) -> None:
    manager: CacheManager = state.caches
    semaphore = asyncio.Semaphore(PREFETCH_CONCURRENCY)

    async def one(ref: TileRef) -> None:
        cache = manager.get(ref.source.cache_key())
        if await asyncio.to_thread(cache.has, ref.z, ref.x, ref.y):
            job["cached"] += 1
            return
        async with semaphore:
            result = await get_tile_upstream(
                state.http,
                ref.source,
                cache,
                ref.z,
                ref.x,
                ref.y,
                state.settings.user_agent,
                state.health,
                state.tile_metrics,
            )
            if result.ok:
                job["fetched"] += 1
                state.tile_metrics.record_prefetch(True)
            else:
                job["failed"] += 1
                state.tile_metrics.record_prefetch(False)

    try:
        await asyncio.gather(*(one(ref) for ref in candidates))
        job["status"] = "done"
    except asyncio.CancelledError:
        job["status"] = "cancelled"
        raise
    except Exception as exc:  # noqa: BLE001 - 后台任务失败只记录，不影响地图
        log.exception("视口预取失败")
        job["status"] = "error"
        job["error"] = str(exc)
    finally:
        job["finished_at"] = time.time()


@router.post("/prefetch")
async def api_prefetch(request: Request, body: PrefetchRequest) -> dict[str, Any]:
    state = request.app.state
    settings = state.settings
    if body.south >= body.north or body.west >= body.east:
        raise HTTPException(status_code=400, detail="无效的视野范围")
    if not settings.prefetch_enabled:
        return {"enabled": False, "queued": 0, "job": None}

    now = time.monotonic()
    running = getattr(state, "prefetch_task", None)
    if (
        running is not None
        and not running.done()
        and now - getattr(state, "prefetch_started_at", 0.0)
        < settings.prefetch_min_interval
    ):
        return {
            "enabled": True,
            "queued": 0,
            "skipped": "cooldown",
            "job": _public_job(state.prefetch_job) if state.prefetch_job else None,
        }

    manager: CacheManager = state.caches
    if manager.total_disk_bytes() >= manager.budget_bytes:
        return {
            "enabled": True,
            "queued": 0,
            "skipped": "budget",
            "job": _public_job(state.prefetch_job) if state.prefetch_job else None,
        }

    limit = max(0, min(int(settings.prefetch_max_tiles), HARD_MAX_TILES))
    max_zoom = max(0, min(int(settings.prefetch_max_zoom), HARD_MAX_ZOOM))
    plans: list[list[TileRef]] = []
    for source_id in dict.fromkeys(body.sources):
        source = state.registry.get(source_id)
        if source is None:
            continue
        plan = _plan_source(
            source,
            body.west,
            body.south,
            body.east,
            body.north,
            body.zoom,
            body.margin,
            max_zoom,
        )
        if plan:
            plans.append(plan)

    candidates = _interleave(plans, limit)
    if not candidates:
        return {
            "enabled": True,
            "queued": 0,
            "job": _public_job(state.prefetch_job) if state.prefetch_job else None,
        }

    if running is not None and not running.done():
        running.cancel()

    sequence = int(getattr(state, "prefetch_seq", 0)) + 1
    state.prefetch_seq = sequence
    job: dict[str, Any] = {
        "id": sequence,
        "status": "running",
        "total": len(candidates),
        "cached": 0,
        "fetched": 0,
        "failed": 0,
        "sources": list(dict.fromkeys(body.sources)),
        "zoom": min(int(math.floor(body.zoom)), max_zoom, 22),
        "started_at": time.time(),
    }
    state.prefetch_job = job
    state.prefetch_started_at = now
    state.prefetch_task = asyncio.create_task(_run_prefetch(state, job, candidates))
    log.info(
        "视口预取：%s 张（%s）",
        len(candidates),
        job["zoom"],
    )
    return {"enabled": True, "queued": len(candidates), "job": _public_job(job)}


@router.get("/prefetch")
async def prefetch_status(request: Request) -> dict[str, Any]:
    state = request.app.state
    job = getattr(state, "prefetch_job", None)
    return {
        "enabled": state.settings.prefetch_enabled,
        "job": _public_job(job) if job else None,
    }
