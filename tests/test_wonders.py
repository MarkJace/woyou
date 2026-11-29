import json
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]


def test_wonders_catalog_shape() -> None:
    data = json.loads((ROOT / "woyou/static/data/wonders.json").read_text(encoding="utf-8"))
    items = data["items"]
    assert data["count"] == 151
    assert data["mapped"] == 150
    assert len(items) == 151
    assert len({item["id"] for item in items}) == 151
    assert sum(item["category"] == "natural" for item in items) == 82
    assert sum(item["category"] == "manmade" for item in items) == 69
    assert all(item["description"] for item in items)
    assert len({item["group"] for item in items}) == 8

    mapped = [item for item in items if item["lat"] is not None]
    assert len(mapped) == 150
    assert all(-90 <= item["lat"] <= 90 for item in mapped)
    assert all(-180 <= item["lon"] <= 180 for item in mapped)
    iss = next(item for item in items if item["id"] == "M50")
    assert iss["lat"] is None and iss["lon"] is None
    assert next(item for item in items if item["id"] == "N01")["name"] == "珠穆朗玛峰"
    assert next(item for item in items if item["id"] == "N51")["name"] == "张掖丹霞"
    assert next(item for item in items if item["id"] == "N45")["imageQuery"] == "艾尔斯岩"
    assert next(item for item in items if item["id"] == "N68")["imageQuery"] == "白沙漠"
    assert next(item for item in items if item["id"] == "N76")["imageUrl"].startswith(
        "https://thumb.wikimedia.org/"
    )
