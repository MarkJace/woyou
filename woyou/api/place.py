"""地点信息：逆地理编码 + 天气 + 城市百科，一次请求返回。"""

from __future__ import annotations

import asyncio
import logging
from urllib.parse import urljoin, urlparse

import httpx
from fastapi import APIRouter, HTTPException, Query, Request
from fastapi.responses import Response

from ..providers import encyclopedia, geocode, weather

log = logging.getLogger(__name__)
router = APIRouter(prefix="/api/v1", tags=["place"])

IMAGE_HOSTS = {
    "tu.zhongwen.wiki",
    "bkimg.cdn.bcebos.com",
    "thumb.wikimedia.org",
    "upload.wikimedia.org",
    "commons.wikimedia.org",
}
_IMAGE_REFERERS = {
    "tu.zhongwen.wiki": "https://www.qiuwenbaike.cn/",
    "bkimg.cdn.bcebos.com": "https://baike.baidu.com/",
}
MAX_IMAGE_BYTES = 5 * 1024 * 1024


async def _weather(
    state, lat: float, lon: float, units: str
) -> dict | None:
    key = (round(lat, 3), round(lon, 3), units)
    cached = state.weather_cache.get(key)
    if cached is not None:
        return cached
    try:
        data = await weather.fetch_weather(state.http, lat, lon, units)
    except httpx.HTTPError as exc:
        log.warning("地点天气请求失败：%s", exc)
        return None
    state.weather_cache.set(key, data)
    return data


@router.get("/place")
async def api_place(
    request: Request,
    lat: float = Query(..., ge=-90, le=90),
    lon: float = Query(..., ge=-180, le=180),
    name: str | None = Query(None, max_length=80),
    units: str = Query("metric", pattern="^(metric|imperial)$"),
    include_city: bool = Query(True),
) -> dict:
    state = request.app.state
    hint = (name or "").strip()
    cache_key = (round(lat, 3), round(lon, 3), hint, units, include_city)
    cached = state.place_cache.get(cache_key)
    if cached is not None:
        return {**cached, "cached": True}

    try:
        location = await geocode.reverse(state.http, lat, lon)
    except (httpx.HTTPError, ValueError):
        location = {
            "name": f"{lat:.4f}, {lon:.4f}",
            "label": f"{lat:.4f}, {lon:.4f}",
            "lat": lat,
            "lon": lon,
            "city": None,
            "state": None,
            "country": None,
        }

    weather_task = asyncio.create_task(_weather(state, lat, lon, units))
    city_name = (location.get("city") or "").strip() or hint
    city = None
    city_error = None
    candidates = [
        name for name in ((location.get("city") or "").strip(), hint) if name
    ]
    if include_city:
        for index, candidate in enumerate(dict.fromkeys(candidates)):
            try:
                city = await asyncio.wait_for(
                    encyclopedia.lookup(
                        state.http, candidate, lat, lon, location.get("country")
                    ),
                    timeout=8.0,
                )
            except Exception as exc:
                city_error = str(exc) or "百科查询超时"
                log.info("城市百科查询失败（%s）：%s", candidate, exc)
                city = None
            if city:
                city_name = candidate
                break
            if index < len(candidates) - 1:
                city_error = None

    try:
        weather_data = await weather_task
    except Exception as exc:
        log.warning("地点天气任务失败：%s", exc)
        weather_data = None
    result = {
        "location": location,
        "weather": weather_data,
        "city": city,
        "city_name": city_name or None,
        "city_error": city_error,
    }
    state.place_cache.set(cache_key, result)
    return {**result, "cached": False}


@router.get("/city")
async def api_city(
    request: Request,
    name: str = Query(..., min_length=1, max_length=80),
    lat: float = Query(..., ge=-90, le=90),
    lon: float = Query(..., ge=-180, le=180),
    country: str | None = Query(None, max_length=80),
) -> dict:
    """单独加载城市百科，避免阻塞地点与天气。"""
    state = request.app.state
    city_name = name.strip()
    cache_key = (city_name, round(lat, 3), round(lon, 3), (country or "").strip())
    cached = state.city_cache.get(cache_key)
    if cached is not None:
        return {**cached, "cached": True}
    try:
        city = await asyncio.wait_for(
            encyclopedia.lookup(state.http, city_name, lat, lon, country),
            timeout=10.0,
        )
    except Exception as exc:
        log.info("城市百科查询失败（%s）：%s", city_name, exc)
        return {"city": None, "city_name": city_name, "error": str(exc), "cached": False}
    result = {"city": city, "city_name": city_name}
    if city:
        state.city_cache.set(cache_key, result)
    return {**result, "cached": False}


async def _fetch_image(
    client: httpx.AsyncClient, url: str, headers: dict[str, str] | None = None
) -> tuple[bytes, str] | None:
    """逐跳校验图片重定向，并流式限制体积，避免被图床 302 到内网。"""
    current = url
    base_headers = dict(headers or {})
    for _ in range(3):
        parsed = urlparse(current)
        if parsed.scheme not in {"http", "https"} or parsed.hostname not in IMAGE_HOSTS:
            return None
        hop_headers = dict(base_headers)
        referer = _IMAGE_REFERERS.get(parsed.hostname or "")
        if referer:
            hop_headers["Referer"] = referer
        async with client.stream(
            "GET",
            current,
            headers=hop_headers,
            timeout=10.0,
            follow_redirects=False,
        ) as response:
            if response.status_code in {301, 302, 303, 307, 308}:
                location = response.headers.get("location")
                if not location:
                    return None
                current = urljoin(current, location)
                continue
            if response.status_code != 200:
                return None
            content_type = (
                response.headers.get("content-type") or "image/jpeg"
            ).split(";")[0].strip()
            if not content_type.startswith("image/"):
                return None
            chunks: list[bytes] = []
            total = 0
            async for chunk in response.aiter_bytes():
                total += len(chunk)
                if total > MAX_IMAGE_BYTES:
                    return None
                chunks.append(chunk)
            if not chunks:
                return None
            return b"".join(chunks), content_type
    return None


@router.get("/city/image")
async def api_city_image(
    request: Request,
    url: str = Query(..., min_length=8, max_length=2048),
) -> Response:
    """代理城市图片，绕开图床对浏览器 Referer/UA 的拦截，并做本地缓存。"""
    parsed = urlparse(url)
    if parsed.scheme not in {"http", "https"} or parsed.hostname not in IMAGE_HOSTS:
        raise HTTPException(status_code=400, detail="不支持的图片来源")
    state = request.app.state
    cached = state.image_cache.get(url)
    if cached is not None:
        body, content_type = cached
        return Response(
            content=body,
            media_type=content_type,
            headers={"Cache-Control": "public, max-age=86400"},
        )
    try:
        result = await _fetch_image(state.http, url)
    except httpx.HTTPError as exc:
        log.info("城市图片代理失败（%s）：%s", parsed.hostname, exc)
        raise HTTPException(status_code=502, detail="图片暂时不可用") from exc
    if result is None:
        raise HTTPException(status_code=502, detail="图片格式或来源不可用")
    body, content_type = result
    state.image_cache.set(url, (body, content_type))
    return Response(
        content=body,
        media_type=content_type,
        headers={"Cache-Control": "public, max-age=86400"},
    )
