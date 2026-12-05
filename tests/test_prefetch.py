"""瓦片单飞与视口预取：并发合并、限流、缓存跳过与开关。"""

from __future__ import annotations

import asyncio

import httpx
import pytest

from woyou.app import create_app
from woyou.config import Settings
from woyou.sources import Source

PNG = {"content-type": "image/png"}


def _settings(tmp_path, **overrides) -> Settings:
    values = {
        "data_dir": tmp_path / "data",
        "cache_max_mb": 64,
        "prefetch_min_interval": 0.0,
        **overrides,
    }
    return Settings(**values)


def _replace_http(app, handler) -> tuple[httpx.AsyncClient, httpx.AsyncClient]:
    original = app.state.http
    replacement = httpx.AsyncClient(transport=httpx.MockTransport(handler))
    app.state.http = replacement
    return original, replacement


def test_single_flight_merges_concurrent_tile_requests(tmp_path) -> None:
    async def run() -> None:
        app = create_app(_settings(tmp_path))
        async with app.router.lifespan_context(app):
            calls: list[str] = []

            async def handler(request: httpx.Request) -> httpx.Response:
                calls.append(str(request.url))
                await asyncio.sleep(0.1)
                return httpx.Response(200, content=b"merged-bytes", headers=PNG)

            original, replacement = _replace_http(app, handler)
            app.state.registry["single"] = Source(
                id="single",
                name="Single",
                url="https://up.example/{z}/{x}/{y}.png",
                max_zoom=4,
            )
            try:
                transport = httpx.ASGITransport(app=app)
                async with httpx.AsyncClient(
                    transport=transport, base_url="http://testserver"
                ) as client:
                    responses = await asyncio.gather(
                        client.get("/tiles/single/2/1/1"),
                        client.get("/tiles/single/2/1/1"),
                    )
                    assert [item.status_code for item in responses] == [200, 200]
                    assert [item.content for item in responses] == [
                        b"merged-bytes",
                        b"merged-bytes",
                    ]
                    assert len(calls) == 1, "并发请求应合并为一次上游抓取"

                    stats = (await client.get("/api/v1/stats")).json()
                    assert stats["tiles"]["misses"] == 2
                    assert stats["tiles"]["upstream_ok"] == 1
                    assert stats["tiles"]["hit_rate"] == 0.0
                    assert stats["tiles"]["upstream_avg_ms"] is not None
                    assert stats["uptime_seconds"] >= 0

                    third = await client.get("/tiles/single/2/1/1")
                    assert third.headers["x-woyou-cache"] == "hit"
                    assert "server-timing" in third.headers
                    stats = (await client.get("/api/v1/stats")).json()
                    assert stats["tiles"]["hits"] == 1
                    assert stats["tiles"]["hit_rate"] == pytest.approx(1 / 3, abs=1e-3)
                    assert stats["tiles"]["hot_avg_ms"] is not None
            finally:
                app.state.http = original
                await replacement.aclose()

    asyncio.run(run())


def test_prefetch_warms_tiles_and_respects_limits(tmp_path) -> None:
    async def run() -> None:
        app = create_app(_settings(tmp_path, prefetch_max_tiles=6))
        async with app.router.lifespan_context(app):
            calls: list[str] = []

            async def handler(request: httpx.Request) -> httpx.Response:
                calls.append(str(request.url))
                await asyncio.sleep(0.01)
                return httpx.Response(200, content=b"tile", headers=PNG)

            original, replacement = _replace_http(app, handler)
            app.state.registry["demo"] = Source(
                id="demo",
                name="Demo",
                url="https://up.example/{z}/{x}/{y}.png",
                max_zoom=6,
            )
            body = {
                "west": 120.0,
                "south": 30.0,
                "east": 120.2,
                "north": 30.2,
                "zoom": 5.2,
                "sources": ["demo"],
                "margin": 0.2,
            }
            try:
                transport = httpx.ASGITransport(app=app)
                async with httpx.AsyncClient(
                    transport=transport, base_url="http://testserver"
                ) as client:
                    started = (await client.post("/api/v1/prefetch", json=body)).json()
                    assert started["enabled"] is True
                    assert 0 < started["queued"] <= 6
                    assert started["job"]["zoom"] == 5

                    job = started["job"]
                    for _ in range(200):
                        status = (await client.get("/api/v1/prefetch")).json()["job"]
                        if status["status"] != "running":
                            job = status
                            break
                        await asyncio.sleep(0.01)
                    assert job["status"] == "done"
                    assert job["total"] <= 6
                    assert job["fetched"] + job["cached"] + job["failed"] == job["total"]
                    assert len(calls) == job["fetched"]

                    # 同一视野再预取：候选仍在，但全部命中缓存，不再打上游。
                    before = len(calls)
                    again = (await client.post("/api/v1/prefetch", json=body)).json()
                    second = again["job"]
                    for _ in range(200):
                        status = (await client.get("/api/v1/prefetch")).json()["job"]
                        if status["status"] != "running":
                            second = status
                            break
                        await asyncio.sleep(0.01)
                    assert second["fetched"] == 0
                    assert second["cached"] == second["total"]
                    assert len(calls) == before

                    unknown = (
                        await client.post(
                            "/api/v1/prefetch", json={**body, "sources": ["missing"]}
                        )
                    ).json()
                    assert unknown["queued"] == 0
            finally:
                app.state.http = original
                await replacement.aclose()

    asyncio.run(run())


def test_prefetch_can_be_disabled(tmp_path) -> None:
    from fastapi.testclient import TestClient

    app = create_app(_settings(tmp_path, prefetch_enabled=False))
    with TestClient(app) as client:
        response = client.post(
            "/api/v1/prefetch",
            json={
                "west": 120,
                "south": 30,
                "east": 121,
                "north": 31,
                "zoom": 5,
                "sources": ["osm"],
            },
        )
        assert response.status_code == 200
        assert response.json()["enabled"] is False
        assert response.json()["queued"] == 0
        assert client.get("/api/v1/config").json()["prefetch"]["enabled"] is False
