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


def _assert_polygon(geometry: dict) -> None:
    assert geometry["type"] == "Polygon"
    ring = geometry["coordinates"][0]
    assert len(ring) >= 4
    assert ring[0] == ring[-1]
    for lon, lat in ring:
        assert -180 <= lon <= 180
        assert -90 <= lat <= 90


def test_basin_dataset_shape() -> None:
    items = _items("basins.json")
    assert len(items) >= 25
    assert len({item["id"] for item in items}) == len(items)
    assert len({item["name"] for item in items}) == len(items)
    required = {
        "id",
        "name",
        "nameEn",
        "kind",
        "type",
        "location",
        "areaKm2",
        "elevationM",
        "rivers",
        "labelLat",
        "labelLon",
        "geometry",
        "description",
        "imageQuery",
    }
    for item in items:
        assert required <= set(item), item["id"]
        assert item["kind"] in {"river", "structural", "sedimentary"}, item["id"]
        assert -90 <= item["labelLat"] <= 90, item["id"]
        assert -180 <= item["labelLon"] <= 180, item["id"]
        assert 0 < item["areaKm2"] <= 8000000, item["id"]
        assert len(item["description"]) >= 8, item["id"]
        _assert_polygon(item["geometry"])

    names = {item["name"] for item in items}
    assert {"亚马孙盆地", "刚果盆地", "塔里木盆地", "柴达木盆地", "四川盆地"} <= names


def test_desert_dataset_shape() -> None:
    items = _items("deserts.json")
    assert len(items) >= 30
    assert len({item["id"] for item in items}) == len(items)
    assert len({item["name"] for item in items}) == len(items)
    required = {
        "id",
        "name",
        "nameEn",
        "kind",
        "type",
        "location",
        "areaKm2",
        "rainfallMm",
        "labelLat",
        "labelLon",
        "geometry",
        "description",
        "imageQuery",
    }
    for item in items:
        assert required <= set(item), item["id"]
        assert item["kind"] in {"hot", "cold", "coastal", "salt"}, item["id"]
        assert -90 <= item["labelLat"] <= 90, item["id"]
        assert -180 <= item["labelLon"] <= 180, item["id"]
        assert 0 < item["areaKm2"] <= 10000000, item["id"]
        assert 0 <= item["rainfallMm"] <= 500, item["id"]
        assert len(item["description"]) >= 8, item["id"]
        _assert_polygon(item["geometry"])

    names = {item["name"] for item in items}
    assert {"撒哈拉沙漠", "戈壁沙漠", "塔克拉玛干沙漠", "阿塔卡马沙漠", "大维多利亚沙漠"} <= names


def test_rainforest_dataset_shape() -> None:
    items = _items("rainforests.json")
    assert len(items) >= 12
    assert len({item["id"] for item in items}) == len(items)
    for item in items:
        assert item["type"] in {"热带雨林", "温带雨林", "亚热带雨林"}, item["id"]
        assert 0 < item["areaKm2"] <= 6000000, item["id"]
        assert -90 <= item["labelLat"] <= 90, item["id"]
        assert -180 <= item["labelLon"] <= 180, item["id"]
        assert len(item["description"]) >= 8, item["id"]
        _assert_polygon(item["geometry"])
    names = {item["name"] for item in items}
    assert {"亚马孙雨林", "刚果雨林", "东南亚雨林", "新几内亚雨林"} <= names


def test_grassland_dataset_shape() -> None:
    items = _items("grasslands.json")
    assert len(items) >= 18
    assert len({item["id"] for item in items}) == len(items)
    for item in items:
        assert item["type"] in {
            "温带草原",
            "热带稀树草原",
            "半干旱草原",
            "高寒草原",
            "洪泛草原",
            "森林草原",
        }, item["id"]
        assert 0 < item["areaKm2"] <= 9000000, item["id"]
        assert -90 <= item["labelLat"] <= 90, item["id"]
        assert -180 <= item["labelLon"] <= 180, item["id"]
        assert len(item["description"]) >= 8, item["id"]
        _assert_polygon(item["geometry"])
    names = {item["name"] for item in items}
    assert {"欧亚草原", "北美大草原", "南美潘帕斯", "非洲稀树草原", "青藏高寒草原"} <= names


def test_permafrost_dataset_shape() -> None:
    items = _items("permafrost.json")
    assert len(items) >= 8
    assert len({item["id"] for item in items}) == len(items)
    for item in items:
        assert item["type"] in {"连续冻土", "不连续冻土", "岛状冻土", "高海拔冻土"}, item["id"]
        assert 0 < item["areaKm2"] <= 6000000, item["id"]
        assert -25 <= item["meanTempC"] <= 0, item["id"]
        assert -90 <= item["labelLat"] <= 90, item["id"]
        assert -180 <= item["labelLon"] <= 180, item["id"]
        assert len(item["description"]) >= 8, item["id"]
        _assert_polygon(item["geometry"])
    names = {item["name"] for item in items}
    assert {"西伯利亚连续冻土", "青藏高原冻土", "加拿大北部冻土"} <= names
