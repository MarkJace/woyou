import asyncio
import io
import json
import sqlite3
import time
import zipfile
from pathlib import Path

import httpx
import pytest
from fastapi.testclient import TestClient

import woyou.app as app_module
from woyou.api import place as place_module
from woyou.app import create_app
from woyou.config import Settings
from woyou.providers.weather import describe, wind_direction
from woyou.sources import Source, load_sources
from woyou.tiles.cache import TileCache
from woyou.tiles.pmtiles import PmtilesArchive


def test_source_tile_url() -> None:
    source = Source(id="demo", name="Demo", url="https://example.com/{z}/{x}/{y}.png")
    assert source.tile_url(3, 6, 2) == "https://example.com/3/6/2.png"
    assert source.cache_key() == "demo"


def test_weather_describe() -> None:
    assert describe(0) == {"label": "晴", "icon": "clear"}
    assert describe(95)["icon"] == "thunder"
    assert describe(999)["label"] == "未知"
    assert wind_direction(0) == "北风"
    assert wind_direction(180) == "南风"


def test_tile_cache_roundtrip(tmp_path) -> None:
    cache = TileCache(tmp_path / "cache.mbtiles", 64 * 1024 * 1024)
    cache.put(2, 1, 3, b"tile-bytes", "image/png")
    result = cache.get(2, 1, 3)
    assert result == (b"tile-bytes", "image/png")
    assert cache.get(2, 0, 0) is None
    assert cache.stats()["tiles"] == 1


def test_app_shell(tmp_path) -> None:
    app = create_app(Settings(data_dir=tmp_path / "data", cache_max_mb=64))
    with TestClient(app) as client:
        assert client.get("/healthz").json()["ok"] is True

        page = client.get("/")
        assert page.status_code == 200
        assert "卧游" in page.text
        assert 'id="nature-btn"' in page.text
        assert 'id="nature-panel"' in page.text
        assert client.get("/static/data/volcanoes.json").json()["count"] >= 90
        assert client.get("/static/data/lakes.json").json()["count"] >= 50
        assert client.get("/static/data/mountains.json").json()["count"] >= 100
        assert client.get("/static/data/basins.json").json()["count"] >= 25
        assert client.get("/static/data/deserts.json").json()["count"] >= 30
        assert client.get("/static/data/rainforests.json").json()["count"] >= 12
        assert client.get("/static/data/grasslands.json").json()["count"] >= 18
        assert client.get("/static/data/permafrost.json").json()["count"] >= 8

        config = client.get("/api/v1/config").json()
        ids = {source["id"] for source in config["sources"]}
        assert {
            "osm",
            "esri-light",
            "esri-imagery",
            "esri-street",
            "gibs-clouds",
            "gibs-elevation",
        } <= ids

        assert client.get("/tiles/unknown/0/0/0").status_code == 404
        assert client.get("/api/v1/weather?lat=91&lon=0").status_code == 422
        assert client.get("/api/v1/streetview?lat=91&lon=0").status_code == 422
        assert (
            client.get(
                "/api/v1/grid?kind=air&west=122&south=30&east=119&north=32"
            ).status_code
            == 400
        )
        assert (
            client.get(
                "/api/v1/grid?kind=nope&west=119&south=30&east=122&north=32"
            ).status_code
            == 422
        )


@pytest.fixture
def client(tmp_path, monkeypatch):
    async def fake_probe(client, source, user_agent="", timeout=5.0, data_dir=None):
        return {"id": source.id, "ok": True, "latency_ms": 1.0, "error": None}

    monkeypatch.setattr(app_module, "probe_source", fake_probe)
    app = create_app(Settings(data_dir=tmp_path / "data", cache_max_mb=64))
    with TestClient(app) as test_client:
        yield test_client


def test_place_api_returns_location_weather_and_city(client, monkeypatch) -> None:
    calls = {"lookup": 0}

    async def fake_reverse(http, lat, lon):
        return {
            "name": "杭州市",
            "label": "杭州市 · 浙江省 · 中国",
            "city": "杭州市",
            "state": "浙江省",
            "country": "中国",
            "type": "城市",
            "lat": lat,
            "lon": lon,
        }

    async def fake_weather(http, lat, lon, units):
        return {"current": {"temp": 20}, "units": {"temperature": "°C"}}

    async def fake_lookup(http, name, lat, lon, country=None):
        calls["lookup"] += 1
        return {"found": True, "title": "杭州市", "extract": "浙江省省会"}

    monkeypatch.setattr(place_module.geocode, "reverse", fake_reverse)
    monkeypatch.setattr(place_module.weather, "fetch_weather", fake_weather)
    monkeypatch.setattr(place_module.encyclopedia, "lookup", fake_lookup)

    response = client.get(
        "/api/v1/place?lat=30.25&lon=120.16&name=杭州市&units=metric"
    )
    assert response.status_code == 200
    body = response.json()
    assert body["location"]["city"] == "杭州市"
    assert body["weather"]["current"]["temp"] == 20
    assert body["city"]["title"] == "杭州市"
    assert body["cached"] is False
    assert calls["lookup"] == 1

    again = client.get(
        "/api/v1/place?lat=30.25&lon=120.16&name=杭州市&units=metric"
    )
    assert again.json()["cached"] is True
    assert calls["lookup"] == 1

    base_only = client.get(
        "/api/v1/place?lat=30.25&lon=120.16&name=杭州市&include_city=0"
    )
    assert base_only.status_code == 200
    assert base_only.json()["city"] is None
    assert base_only.json()["city_name"] == "杭州市"
    city = client.get(
        "/api/v1/city?name=杭州市&lat=30.25&lon=120.16&country=中国"
    )
    assert city.status_code == 200
    assert city.json()["city"]["title"] == "杭州市"
    assert calls["lookup"] == 2
    assert client.get("/api/v1/place?lat=91&lon=0").status_code == 422
    assert client.get("/api/v1/city?name=&lat=30&lon=120").status_code == 422


def test_city_image_proxy_rejects_unknown_host(client) -> None:
    response = client.get(
        "/api/v1/city/image", params={"url": "https://example.com/a.png"}
    )
    assert response.status_code == 400


def test_bookmarks_crud_and_geojson(client) -> None:
    created = client.post(
        "/api/v1/bookmarks",
        json={"lat": 30.2, "lon": 120.1, "zoom": 12, "title": "西湖", "note": "断桥"},
    )
    assert created.status_code == 201
    bookmark = created.json()["bookmark"]
    assert bookmark["title"] == "西湖"
    assert client.get("/api/v1/bookmarks").json()["count"] == 1

    updated = client.patch(
        f"/api/v1/bookmarks/{bookmark['id']}", json={"note": "冬天的断桥"}
    )
    assert updated.json()["bookmark"]["note"] == "冬天的断桥"

    exported = client.get("/api/v1/bookmarks/export")
    assert exported.status_code == 200
    assert exported.headers["content-type"].startswith("application/json")
    feature = exported.json()["features"][0]
    assert feature["geometry"] == {"type": "Point", "coordinates": [120.1, 30.2]}
    assert feature["properties"]["title"] == "西湖"

    imported = client.post(
        "/api/v1/bookmarks/import",
        json={
            "type": "FeatureCollection",
            "features": [
                {**feature, "properties": {**feature["properties"], "title": "苏堤"}},
                {"type": "Feature", "geometry": {"type": "LineString", "coordinates": []}},
                {
                    "type": "Feature",
                    "geometry": {"type": "Point", "coordinates": [999, 0]},
                    "properties": {},
                },
            ],
        },
    )
    assert imported.json() == {"imported": 1, "skipped": 2, "duplicates": 0}
    assert client.get("/api/v1/bookmarks").json()["count"] == 2

    repeated = client.post(
        "/api/v1/bookmarks/import",
        json={
            "type": "FeatureCollection",
            "features": [
                {**feature, "properties": {**feature["properties"], "title": "苏堤"}}
            ],
        },
    )
    assert repeated.json() == {"imported": 0, "skipped": 0, "duplicates": 1}
    assert client.get("/api/v1/bookmarks").json()["count"] == 2

    extra = [
        client.post(
            "/api/v1/bookmarks",
            json={"lat": 31.0 + index, "lon": 121.0, "title": f"测试 {index}"},
        ).json()["bookmark"]["id"]
        for index in range(2)
    ]
    bulk = client.post("/api/v1/bookmarks/bulk-delete", json={"ids": extra})
    assert bulk.json()["deleted"] == 2
    assert client.post("/api/v1/bookmarks/bulk-delete", json={"ids": []}).status_code == 422

    assert client.delete(f"/api/v1/bookmarks/{bookmark['id']}").json()["deleted"] == bookmark["id"]
    assert client.delete(f"/api/v1/bookmarks/{bookmark['id']}").status_code == 404
    assert client.post("/api/v1/bookmarks", json={"lat": 91, "lon": 0}).status_code == 422


def test_visits_dedupe_and_clear(client) -> None:
    first = client.post("/api/v1/visits", json={"lat": 31.23, "lon": 121.47, "zoom": 9})
    assert first.status_code == 201
    assert first.json()["visit"]["deduped"] is False

    second = client.post("/api/v1/visits", json={"lat": 31.231, "lon": 121.471, "zoom": 10})
    assert second.json()["visit"]["deduped"] is True
    assert client.get("/api/v1/visits").json()["count"] == 1

    client.post("/api/v1/visits", json={"lat": 39.9, "lon": 116.4, "zoom": 9})
    assert client.get("/api/v1/visits").json()["count"] == 2
    assert client.delete("/api/v1/visits").json()["deleted"] == 2


def test_cache_management(client) -> None:
    cache = client.app.state.caches.get("demo")
    cache.put(0, 0, 0, b"tile-bytes", "image/png")

    stats = client.get("/api/v1/cache").json()
    assert stats["budget_mb"] == 64
    assert stats["total_tiles"] >= 1
    assert "demo" in {entry["key"] for entry in stats["sources"]}

    budget = client.put("/api/v1/cache/budget", json={"mb": 128})
    assert budget.status_code == 200
    assert budget.json()["budget_mb"] == 128
    assert client.get("/api/v1/config").json()["cache"]["max_mb"] == 128

    cleared = client.delete("/api/v1/cache/demo")
    assert cleared.status_code == 200
    assert cleared.json()["freed_bytes"] > 0
    assert client.delete("/api/v1/cache/demo").status_code == 404


def test_health_reports_internal_and_annual(client) -> None:
    data = client.get("/api/v1/health").json()
    assert data["summary"]["total"] == sum(
        1 for item in data["sources"] if not item["internal"]
    )
    assert any(item["internal"] for item in data["sources"])
    annual = [item for item in data["sources"] if item["group"] == "annual"]
    assert annual == []
    assert all("latency_ms" in item for item in data["sources"])


def test_annual_sources_are_exposed(client) -> None:
    sources = client.get("/api/v1/config").json()["sources"]
    annual = [item for item in sources if item.get("group") == "annual"]
    assert len(annual) == 8
    assert {item["id"] for item in annual} >= {
        "eox-s2cloudless-2017",
        "eox-s2cloudless-2024",
    }


def test_source_protocols() -> None:
    tms = Source(id="tms", name="TMS", url="https://example.com/{z}/{x}/{y}.png", protocol="tms")
    assert tms.tile_url(2, 1, 0).endswith("/2/1/3.png")

    sub = Source(
        id="sub",
        name="Sub",
        url="https://{s}.example.com/{z}/{x}/{y}.png",
        subdomains=["a", "b", "c"],
    )
    assert "b.example.com" in sub.tile_url(3, 1, 0)

    wmts = Source(
        id="wmts",
        name="WMTS",
        url="https://t{s}.example.com/wmts",
        protocol="wmts",
        subdomains=["0"],
        wmts={
            "layer": "img",
            "tilematrixset": "w",
            "format": "tiles",
            "params": {"tk": "secret"},
        },
    )
    url = wmts.tile_url(3, 2, 1)
    assert "t0.example.com" in url
    assert "TILEMATRIX=3" in url
    assert "TILECOL=2" in url
    assert "TILEROW=1" in url
    assert "tk=secret" in url


def test_pmtiles_reader_fixture() -> None:
    path = Path(__file__).parent / "fixtures" / "sample.pmtiles"
    archive = PmtilesArchive(path)
    assert archive.header["version"] == 3
    assert archive.get(0, 0, 0) == b"hello-pmtiles-0"
    assert archive.get(1, 0, 0) == b"hello-pmtiles-1"
    assert archive.get(2, 0, 0) is None
    assert archive.metadata()["name"] == "sample"
    archive.close()


def test_pmtiles_is_served_by_proxy(client) -> None:
    fixture = Path(__file__).parent / "fixtures" / "sample.pmtiles"
    client.app.state.registry["local"] = Source(
        id="local",
        name="本地库",
        type="pmtiles",
        path=str(fixture),
        category="overlay",
        format="pbf",
        max_zoom=1,
        cache=False,
    )
    response = client.get("/tiles/local/0/0/0")
    assert response.status_code == 200
    assert response.content == b"hello-pmtiles-0"
    assert response.headers["content-type"].startswith("application/vnd.mapbox-vector-tile")
    assert client.get("/tiles/local/2/0/0").status_code == 204


def test_sources_yaml_plugin_fields(tmp_path) -> None:
    from woyou.sources import load_sources

    path = tmp_path / "sources.yaml"
    path.write_text(
        """
- id: offline-vector
  name: 离线矢量
  type: pmtiles
  path: offline/city.pmtiles
  category: overlay
  format: pbf
  max_zoom: 14
  layers:
    - id: buildings
      type: fill
      source-layer: building
      paint:
        fill-color: "#888888"
""",
        encoding="utf-8",
    )
    sources = load_sources(path)
    source = sources["offline-vector"]
    assert source.type == "pmtiles"
    assert source.path == "offline/city.pmtiles"
    assert source.layers[0]["source-layer"] == "building"


def test_mapillary_provider_parsing() -> None:
    from woyou.providers.streetview import fetch_mapillary

    def handler(request: httpx.Request) -> httpx.Response:
        assert request.url.params["access_token"] == "token"
        return httpx.Response(
            200,
            json={
                "data": [
                    {
                        "id": "123",
                        "geometry": {"type": "Point", "coordinates": [121.4705, 31.2309]},
                        "thumb_1024_url": "https://example.com/thumb.jpg",
                        "is_pano": True,
                        "captured_at": 1700000000000,
                        "compass_angle": 90,
                    }
                ]
            },
        )

    async def run() -> dict:
        async with httpx.AsyncClient(transport=httpx.MockTransport(handler)) as client:
            return await fetch_mapillary(client, "token", 31.2304, 121.4737, 500, 100)

    data = asyncio.run(run())
    assert data["source"] == "Mapillary"
    assert data["count"] == 1
    image = data["images"][0]
    assert image["is_pano"] is True
    assert image["provider"] == "mapillary"
    assert image["distance"] < 500


def test_mapillary_requires_token(client) -> None:
    response = client.get(
        "/api/v1/streetview?lat=31.23&lon=121.47&provider=mapillary"
    )
    assert response.status_code == 400
    assert "token" in response.json()["detail"].lower()


def test_export_estimate_and_package(client, monkeypatch, tmp_path) -> None:
    import woyou.api.export as export_api

    async def fake_download(app, source, z, x, y):
        return b"fake-tile", "image/png"

    monkeypatch.setattr(export_api, "_download_tile", fake_download)
    body = {
        "west": 0,
        "south": 0,
        "east": 1,
        "north": 1,
        "min_zoom": 1,
        "max_zoom": 1,
        "sources": ["eox-s2cloudless-2024"],
    }
    estimate = client.post("/api/v1/export/estimate", json=body)
    assert estimate.status_code == 200
    assert estimate.json()["total"] == 2
    assert estimate.json()["too_many"] is False

    created = client.post("/api/v1/export", json=body)
    assert created.status_code == 200
    job_id = created.json()["id"]
    status = created.json()
    for _ in range(60):
        status = client.get(f"/api/v1/export/{job_id}").json()
        if status["status"] != "running":
            break
        time.sleep(0.05)
    assert status["status"] == "done"
    assert status["done"] == 2
    assert status["failed"] == 0

    download = client.get(f"/api/v1/export/{job_id}/download")
    assert download.status_code == 200
    assert download.headers["content-type"] == "application/zip"
    with zipfile.ZipFile(io.BytesIO(download.content)) as archive:
        names = archive.namelist()
        archive.extract("eox-s2cloudless-2024.mbtiles", tmp_path)
    assert "eox-s2cloudless-2024.mbtiles" in names
    assert "README.txt" in names
    conn = sqlite3.connect(tmp_path / "eox-s2cloudless-2024.mbtiles")
    try:
        assert conn.execute("SELECT COUNT(*) FROM tiles").fetchone()[0] == 2
        assert conn.execute("SELECT tile_data FROM tiles LIMIT 1").fetchone()[0] == b"fake-tile"
    finally:
        conn.close()


def test_export_rejects_oversized_and_local_sources(client) -> None:
    body = {
        "west": -180,
        "south": -80,
        "east": 180,
        "north": 80,
        "min_zoom": 1,
        "max_zoom": 12,
        "sources": ["eox-s2cloudless-2024"],
    }
    estimate = client.post("/api/v1/export/estimate", json=body).json()
    assert estimate["too_many"] is True
    assert client.post("/api/v1/export", json=body).status_code == 400

    pmtiles = client.post(
        "/api/v1/export/estimate",
        json={**body, "max_zoom": 2, "sources": ["local-missing"]},
    )
    assert pmtiles.status_code == 400


def test_pwa_routes(client) -> None:
    manifest = client.get("/manifest.webmanifest")
    assert manifest.status_code == 200
    assert manifest.json()["short_name"] == "卧游"
    worker = client.get("/sw.js")
    assert worker.status_code == 200
    assert worker.headers["service-worker-allowed"] == "/"
    assert client.get("/static/icon-192.png").status_code == 200
    providers = client.get("/api/v1/config").json()["streetview"]["providers"]
    assert "kartaview" in providers


def test_mapillary_provider_when_token_configured(tmp_path) -> None:
    app = create_app(
        Settings(data_dir=tmp_path / "data", cache_max_mb=64, mapillary_token="token")
    )
    with TestClient(app) as client:
        providers = client.get("/api/v1/config").json()["streetview"]["providers"]
    assert providers == ["kartaview", "mapillary"]


def test_export_rejects_restricted_sources(client) -> None:
    body = {
        "west": 0,
        "south": 0,
        "east": 1,
        "north": 1,
        "min_zoom": 1,
        "max_zoom": 1,
        "sources": ["osm"],
    }
    response = client.post("/api/v1/export/estimate", json=body)
    assert response.status_code == 400
    assert "条款" in response.json()["detail"]


def test_frontend_source_fixture_is_current() -> None:
    fixture = json.loads(
        (Path(__file__).parent / "fixtures" / "sources.mock.json").read_text(
            encoding="utf-8"
        )
    )
    current = [source.public() for source in load_sources().values()]
    assert [item["id"] for item in fixture] == [item["id"] for item in current]
