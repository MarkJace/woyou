"""收藏与足迹 API。"""

from __future__ import annotations

from typing import Annotated, Any

from fastapi import APIRouter, Body, HTTPException, Query, Request
from fastapi.responses import JSONResponse
from pydantic import BaseModel, Field

from ..db import Database

router = APIRouter(prefix="/api/v1", tags=["bookmarks"])


class BookmarkCreate(BaseModel):
    lat: float = Field(..., ge=-90, le=90)
    lon: float = Field(..., ge=-180, le=180)
    zoom: float = Field(8, ge=1, le=22)
    title: str = Field("", max_length=120)
    note: str = Field("", max_length=2000)


class BookmarkUpdate(BaseModel):
    lat: float | None = Field(None, ge=-90, le=90)
    lon: float | None = Field(None, ge=-180, le=180)
    zoom: float | None = Field(None, ge=1, le=22)
    title: str | None = Field(None, max_length=120)
    note: str | None = Field(None, max_length=2000)


class VisitCreate(BaseModel):
    lat: float = Field(..., ge=-90, le=90)
    lon: float = Field(..., ge=-180, le=180)
    zoom: float = Field(8, ge=1, le=22)


class BookmarkBulkDelete(BaseModel):
    ids: list[int] = Field(..., min_length=1, max_length=1000)


def _duplicate_key(lat: float, lon: float, title: str) -> tuple[float, float, str]:
    """坐标约 1 米精度 + 规范化标题；用于导入时跳过重复收藏。"""
    normalized = " ".join(str(title or "").split()).lower()
    return (round(float(lat), 5), round(float(lon), 5), normalized)


def _db(request: Request) -> Database:
    return request.app.state.db


def _feature(bookmark: dict[str, Any]) -> dict[str, Any]:
    return {
        "type": "Feature",
        "geometry": {
            "type": "Point",
            "coordinates": [bookmark["lon"], bookmark["lat"]],
        },
        "properties": {
            "id": bookmark["id"],
            "title": bookmark["title"],
            "note": bookmark["note"],
            "zoom": bookmark["zoom"],
            "created_at": bookmark["created_at"],
        },
    }


# 静态路径必须声明在 /bookmarks/{bookmark_id} 之前，否则 "export" 会被当成 id。
@router.get("/bookmarks/export")
async def export_bookmarks(request: Request) -> JSONResponse:
    features = [_feature(item) for item in _db(request).list_bookmarks()]
    payload = {"type": "FeatureCollection", "features": features}
    return JSONResponse(
        payload,
        headers={
            "Content-Disposition": 'attachment; filename="woyou-bookmarks.geojson"',
        },
    )


@router.post("/bookmarks/import")
async def import_bookmarks(
    request: Request, payload: Annotated[dict[str, Any], Body()]
) -> dict[str, Any]:
    if payload.get("type") == "FeatureCollection":
        features = payload.get("features")
    elif payload.get("type") == "Feature":
        features = [payload]
    else:
        features = None
    if not isinstance(features, list):
        raise HTTPException(status_code=400, detail="需要 GeoJSON Feature 或 FeatureCollection")

    db = _db(request)
    imported = 0
    skipped = 0
    duplicates = 0
    existing = {
        _duplicate_key(item["lat"], item["lon"], item["title"])
        for item in db.list_bookmarks()
    }
    for feature in features[:2000]:
        if not isinstance(feature, dict):
            skipped += 1
            continue
        geometry = feature.get("geometry") or {}
        if geometry.get("type") != "Point":
            skipped += 1
            continue
        coordinates = geometry.get("coordinates") or []
        if not isinstance(coordinates, (list, tuple)) or len(coordinates) < 2:
            skipped += 1
            continue
        try:
            lon = float(coordinates[0])
            lat = float(coordinates[1])
        except (TypeError, ValueError):
            skipped += 1
            continue
        if not (-90 <= lat <= 90 and -180 <= lon <= 180):
            skipped += 1
            continue
        props = feature.get("properties") or {}
        try:
            zoom = float(props.get("zoom") or 10)
        except (TypeError, ValueError):
            zoom = 10
        zoom = min(22.0, max(1.0, zoom))
        title = str(props.get("title") or props.get("name") or "")[:120]
        note = str(props.get("note") or props.get("description") or "")[:2000]
        key = _duplicate_key(lat, lon, title)
        if key in existing:
            duplicates += 1
            continue
        db.add_bookmark(lat, lon, zoom, title, note)
        existing.add(key)
        imported += 1
    return {"imported": imported, "skipped": skipped, "duplicates": duplicates}


@router.post("/bookmarks/bulk-delete")
async def bulk_delete_bookmarks(
    request: Request, body: BookmarkBulkDelete
) -> dict[str, Any]:
    return {"deleted": _db(request).delete_bookmarks(body.ids)}


@router.get("/bookmarks")
async def list_bookmarks(request: Request) -> dict[str, Any]:
    items = _db(request).list_bookmarks()
    return {"bookmarks": items, "count": len(items)}


@router.post("/bookmarks", status_code=201)
async def create_bookmark(request: Request, body: BookmarkCreate) -> dict[str, Any]:
    item = _db(request).add_bookmark(
        body.lat, body.lon, body.zoom, body.title.strip(), body.note.strip()
    )
    return {"bookmark": item}


@router.get("/bookmarks/{bookmark_id}")
async def get_bookmark(request: Request, bookmark_id: int) -> dict[str, Any]:
    item = _db(request).get_bookmark(bookmark_id)
    if item is None:
        raise HTTPException(status_code=404, detail="收藏不存在")
    return {"bookmark": item}


@router.patch("/bookmarks/{bookmark_id}")
async def update_bookmark(
    request: Request, bookmark_id: int, body: BookmarkUpdate
) -> dict[str, Any]:
    db = _db(request)
    if db.get_bookmark(bookmark_id) is None:
        raise HTTPException(status_code=404, detail="收藏不存在")
    fields = body.model_dump(exclude_none=True)
    for key in ("title", "note"):
        if key in fields:
            fields[key] = fields[key].strip()
    item = db.update_bookmark(bookmark_id, fields)
    return {"bookmark": item}


@router.delete("/bookmarks/{bookmark_id}")
async def delete_bookmark(request: Request, bookmark_id: int) -> dict[str, Any]:
    if not _db(request).delete_bookmark(bookmark_id):
        raise HTTPException(status_code=404, detail="收藏不存在")
    return {"deleted": bookmark_id}


@router.get("/visits")
async def list_visits(
    request: Request, limit: int = Query(200, ge=1, le=2000)
) -> dict[str, Any]:
    items = _db(request).list_visits(limit)
    return {"visits": items, "count": len(items)}


@router.post("/visits", status_code=201)
async def create_visit(request: Request, body: VisitCreate) -> dict[str, Any]:
    item = _db(request).add_visit(body.lat, body.lon, body.zoom)
    return {"visit": item}


@router.delete("/visits")
async def clear_visits(request: Request) -> dict[str, Any]:
    return {"deleted": _db(request).clear_visits()}
