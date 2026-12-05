"""全球主要湖泊与山峰/山脉数据：结构、范围与代表性条目。"""

from __future__ import annotations

import json
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
DATA = ROOT / "woyou" / "static" / "data"


def _items(name: str) -> list[dict]:
    payload = json.loads((DATA / name).read_text(encoding="utf-8"))
    items = payload["items"]
    assert payload["count"] == len(items)
    assert payload["note"]
    return items


def test_lake_dataset_shape() -> None:
    items = _items("lakes.json")
    assert len(items) >= 50
    ids = {item["id"] for item in items}
    names = {item["name"] for item in items}
    assert len(ids) == len(items)
    assert len(names) == len(items)

    required = {
        "id",
        "name",
        "nameEn",
        "location",
        "lat",
        "lon",
        "type",
        "areaKm2",
        "maxDepthM",
        "elevationM",
        "description",
        "imageQuery",
    }
    for item in items:
        assert required <= set(item), item["id"]
        assert -90 <= item["lat"] <= 90, item["id"]
        assert -180 <= item["lon"] <= 180, item["id"]
        assert 0 < item["areaKm2"] <= 400000, item["id"]
        assert 0 < item["maxDepthM"] <= 2000, item["id"]
        assert -4000 <= item["elevationM"] <= 5000, item["id"]
        assert len(item["description"]) >= 8, item["id"]

    names = {item["name"] for item in items}
    assert {"里海", "苏必利尔湖", "贝加尔湖", "的的喀喀湖", "青海湖", "死海"} <= names


def test_mountain_dataset_shape() -> None:
    items = _items("mountains.json")
    assert len(items) >= 100
    assert sum(1 for item in items if item["kind"] == "peak") >= 70
    assert sum(1 for item in items if item["kind"] == "range") >= 30

    ids = {item["id"] for item in items}
    names = {item["name"] for item in items}
    assert len(ids) == len(items)
    assert len(names) == len(items)

    required = {
        "id",
        "name",
        "nameEn",
        "kind",
        "type",
        "location",
        "range",
        "lat",
        "lon",
        "elevation",
        "highestPoint",
        "description",
        "imageQuery",
    }
    for item in items:
        assert required <= set(item), item["id"]
        assert item["kind"] in {"peak", "range"}, item["id"]
        assert -90 <= item["lat"] <= 90, item["id"]
        assert -180 <= item["lon"] <= 180, item["id"]
        assert 0 < item["elevation"] <= 9000, item["id"]
        assert len(item["description"]) >= 8, item["id"]
        if item["kind"] == "range":
            assert item["highestPoint"], item["id"]

    names = {item["name"] for item in items}
    assert {"珠穆朗玛峰", "乔戈里峰", "阿空加瓜", "德纳里", "勃朗峰", "喜马拉雅山脉"} <= names
