"""KartaView 街景照片。

KartaView（原 OpenStreetCam）的读取接口无需 key，当前网络可直连。
注意：覆盖密度因地区差异很大，中国境内通常很稀疏。
"""

from __future__ import annotations

import asyncio
import math
from datetime import UTC, datetime

import httpx

KARTAVIEW_URL = "https://api.kartaview.org/2.0/photo/"
STORAGE_BASE = "https://storage3.openstreetcam.org/files/photo/"
MAPILLARY_URL = "https://graph.mapillary.com/images"


def _distance_m(lat1: float, lon1: float, lat2: float, lon2: float) -> float:
    radius = 6371008.8
    dlat = math.radians(lat2 - lat1)
    dlon = math.radians(lon2 - lon1)
    a = (
        math.sin(dlat / 2) ** 2
        + math.cos(math.radians(lat1)) * math.cos(math.radians(lat2)) * math.sin(dlon / 2) ** 2
    )
    return 2 * radius * math.asin(min(1, math.sqrt(a)))


async def image_urls(client: httpx.AsyncClient, image_id: str) -> list[str]:
    """按优先级返回某张照片可尝试的图片地址。"""
    response = await client.get(f"https://api.kartaview.org/2.0/photo/{image_id}")
    response.raise_for_status()
    payload = response.json()
    photo = (payload.get("result") or {}).get("data") or {}
    candidates = [
        photo.get("imageProcUrl"),
        photo.get("fileurlProc"),
        photo.get("imageThUrl"),
        photo.get("imageLthUrl"),
        photo.get("fileurlTh"),
        photo.get("fileurlLth"),
    ]
    return [url for url in candidates if url]


async def _keep_available(
    client: httpx.AsyncClient, images: list[dict]
) -> list[dict]:
    """KartaView 的历史数据里混有不少已失效的图片，先用 Range 请求过滤。"""
    semaphore = asyncio.Semaphore(12)

    async def usable(image: dict) -> bool:
        async with semaphore:
            for url in (image.get("image"), image.get("image_fallback")):
                if not url:
                    continue
                try:
                    response = await client.get(
                        url,
                        headers={"Range": "bytes=0-0"},
                        timeout=5.0,
                    )
                except httpx.HTTPError:
                    continue
                if response.status_code in (200, 206) and response.content:
                    return True
        return False

    checks = await asyncio.gather(*(usable(image) for image in images))
    return [image for image, ok in zip(images, checks) if ok]


async def fetch_streetview(
    client: httpx.AsyncClient,
    lat: float,
    lon: float,
    radius: int = 500,
    limit: int = 100,
) -> dict:
    response = await client.get(
        KARTAVIEW_URL,
        params={
            "lat": round(lat, 5),
            "lng": round(lon, 5),
            "radius": radius,
            "itemsPerPage": limit,
        },
    )
    response.raise_for_status()
    payload = response.json()

    status = payload.get("status") or {}
    if status.get("httpCode") not in (None, 200):
        raise ValueError(status.get("apiMessage") or "KartaView 查询失败")
    if payload.get("code") not in (None, 200):
        raise ValueError(payload.get("message") or "KartaView 查询失败")

    photos = (payload.get("result") or {}).get("data") or []
    images: list[dict] = []
    for photo in photos:
        filepath = photo.get("filepathProc") or photo.get("filepath")
        if not filepath:
            continue
        thumb_path = photo.get("filepathTh") or filepath
        image_url = (
            photo.get("imageProcUrl")
            or photo.get("fileurlProc")
            or STORAGE_BASE + filepath
        )
        fallback_url = photo.get("fileurlProc") or STORAGE_BASE + filepath
        thumb_url = (
            photo.get("imageThUrl")
            or photo.get("imageLthUrl")
            or STORAGE_BASE + thumb_path
        )
        try:
            distance = float(photo.get("distance") or 0)
        except (TypeError, ValueError):
            distance = 0.0
        images.append(
            {
                "id": str(photo.get("id")),
                "lat": photo.get("lat"),
                "lon": photo.get("lng"),
                "image": image_url,
                "image_fallback": fallback_url,
                "thumb": thumb_url,
                "projection": photo.get("projection") or "PLANE",
                "is_pano": (photo.get("projection") or "PLANE") != "PLANE",
                "heading": photo.get("heading"),
                "captured": photo.get("dateAdded"),
                "sequence": photo.get("sequenceId"),
                "sequence_index": photo.get("sequenceIndex"),
                "distance": round(distance, 1),
                "provider": "kartaview",
            }
        )

    images.sort(key=lambda item: item["distance"])
    images = await _keep_available(client, images[:12])
    return {
        "source": "KartaView",
        "count": len(images),
        "center": {"lat": lat, "lon": lon},
        "radius": radius,
        "images": images,
    }


async def fetch_mapillary(
    client: httpx.AsyncClient,
    token: str,
    lat: float,
    lon: float,
    radius: int = 500,
    limit: int = 100,
) -> dict:
    """Mapillary 可选后端：需要 access token，覆盖比 KartaView 好很多。"""
    dlat = radius / 111320
    dlon = radius / (111320 * max(0.2, math.cos(math.radians(lat))))
    west, east = lon - dlon, lon + dlon
    south, north = lat - dlat, lat + dlat
    params = {
        "access_token": token,
        "fields": "id,geometry,thumb_1024_url,thumb_2048_url,is_pano,captured_at,compass_angle,sequence",
        "bbox": f"{west:.6f},{south:.6f},{east:.6f},{north:.6f}",
        "limit": min(limit, 100),
    }
    response = await client.get(MAPILLARY_URL, params=params)
    response.raise_for_status()
    payload = response.json()
    data = payload.get("data") or []
    images: list[dict] = []
    for item in data:
        geometry = item.get("geometry") or {}
        coordinates = geometry.get("coordinates") or []
        if len(coordinates) < 2:
            continue
        image_lon, image_lat = float(coordinates[0]), float(coordinates[1])
        distance = _distance_m(lat, lon, image_lat, image_lon)
        if distance > radius * 1.05:
            continue
        url = item.get("thumb_2048_url") or item.get("thumb_1024_url")
        if not url:
            continue
        captured = item.get("captured_at")
        if isinstance(captured, (int, float)):
            captured = datetime.fromtimestamp(captured / 1000, UTC).strftime(
                "%Y-%m-%dT%H:%M:%SZ"
            )
        is_pano = bool(item.get("is_pano"))
        images.append(
            {
                "id": str(item.get("id")),
                "lat": image_lat,
                "lon": image_lon,
                "image": url,
                "image_fallback": url,
                "thumb": url,
                "projection": "EQUIRECTANGULAR" if is_pano else "PLANE",
                "is_pano": is_pano,
                "heading": item.get("compass_angle"),
                "captured": captured,
                "sequence": item.get("sequence"),
                "sequence_index": None,
                "distance": round(distance, 1),
                "provider": "mapillary",
            }
        )
    images.sort(key=lambda item: item["distance"])
    return {
        "source": "Mapillary",
        "count": len(images),
        "center": {"lat": lat, "lon": lon},
        "radius": radius,
        "images": images[:12],
    }


async def mapillary_image_urls(
    client: httpx.AsyncClient, token: str, image_id: str
) -> list[str]:
    response = await client.get(
        f"https://graph.mapillary.com/{image_id}",
        params={
            "access_token": token,
            "fields": "thumb_1024_url,thumb_2048_url,thumb_original_url",
        },
    )
    response.raise_for_status()
    payload = response.json()
    return [
        url
        for url in (
            payload.get("thumb_original_url"),
            payload.get("thumb_2048_url"),
            payload.get("thumb_1024_url"),
        )
        if url
    ]
