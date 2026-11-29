import json
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]


def test_rivers_catalog_shape() -> None:
    data = json.loads((ROOT / "woyou/static/data/rivers.json").read_text(encoding="utf-8"))
    rivers = data["rivers"]["features"]
    basins = data["basins"]["features"]
    assert data["riverCount"] == 462
    assert data["basinCount"] == 292
    assert len(rivers) == 462
    assert len(basins) == 292
    assert len(data["details"]) >= 25
    assert data["details"]["Amazonas"]["nameZh"] == "亚马孙河"
    assert data["details"]["Chang Jiang"]["nameZh"] == "长江"
    assert all(feature["geometry"] for feature in rivers)
    assert all(feature["geometry"] for feature in basins)
    assert all(
        (feature["properties"].get("areaKm2") or 0) > 0 for feature in basins
    )
    basin_ids = {str(feature["properties"]["basinId"]) for feature in basins}
    assigned = [
        feature for feature in rivers if feature["properties"].get("basinIds")
    ]
    assert len(assigned) >= 450
    for feature in assigned:
        for basin_id in feature["properties"]["basinIds"].split(","):
            assert basin_id in basin_ids
    amazon = next(
        feature
        for feature in rivers
        if feature["properties"].get("detailKey") == "Amazonas"
    )
    assert amazon["properties"]["nameZh"] == "亚马孙河"
