"""世界主要火山数据：结构、坐标范围与关键条目。"""

from __future__ import annotations

import json
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
DATA = ROOT / "woyou" / "static" / "data" / "volcanoes.json"


def _payload() -> dict:
    return json.loads(DATA.read_text(encoding="utf-8"))


def test_volcano_dataset_shape() -> None:
    payload = _payload()
    items = payload["items"]
    assert payload["count"] == len(items)
    assert len(items) >= 90
    assert "编辑整理" in payload["source"]
    assert "近似值" in payload["note"]

    ids = {item["id"] for item in items}
    names = {item["name"] for item in items}
    assert len(ids) == len(items)
    assert len(names) == len(items)

    required = {
        "id",
        "name",
        "nameEn",
        "country",
        "location",
        "lat",
        "lon",
        "type",
        "elevation",
        "lastEruption",
        "status",
        "description",
        "imageQuery",
    }
    for item in items:
        assert required <= set(item), item["id"]
        assert -90 <= item["lat"] <= 90, item["id"]
        assert -180 <= item["lon"] <= 180, item["id"]
        assert -500 <= item["elevation"] <= 7000, item["id"]
        assert item["status"] in {"活跃", "休眠"}, item["id"]
        assert len(item["description"]) >= 8, item["id"]
        assert item["name"] in item["imageQuery"]


def test_volcano_dataset_has_representative_entries() -> None:
    names = {item["name"] for item in _payload()["items"]}
    assert {
        "富士山",
        "喀拉喀托",
        "埃特纳",
        "维苏威",
        "基拉韦厄",
        "圣海伦斯",
        "乞力马扎罗",
        "长白山天池",
    } <= names


def test_volcano_status_counts_are_consistent() -> None:
    items = _payload()["items"]
    active = [item for item in items if item["status"] == "活跃"]
    dormant = [item for item in items if item["status"] == "休眠"]
    assert len(active) + len(dormant) == len(items)
    assert len(active) > len(dormant)
