"""瓦片代理状态码、缓存头与上游错误映射。"""

from __future__ import annotations

import asyncio

import httpx
import pytest
from fastapi.testclient import TestClient

from woyou.app import create_app
from woyou.config import Settings
from woyou.sources import Source


@pytest.fixture
def client(tmp_path):
    app = create_app(Settings(data_dir=tmp_path / "data", cache_max_mb=64))
    with TestClient(app) as test_client:
        yield test_client


def _install_transport(client, handler) -> httpx.AsyncClient:
    replacement = httpx.AsyncClient(transport=httpx.MockTransport(handler))
    client.app.state.http = replacement
    return replacement


def test_proxy_cache_hit_and_status_codes(client) -> None:
    calls: list[str] = []

    def handler(request: httpx.Request) -> httpx.Response:
        calls.append(str(request.url))
        if "bad500" in str(request.url):
            return httpx.Response(500)
        if "bad404" in str(request.url):
            return httpx.Response(404)
        if "text" in str(request.url):
            return httpx.Response(200, content=b"hello", headers={"content-type": "text/plain"})
        return httpx.Response(
            200, content=b"png-bytes", headers={"content-type": "image/png"}
        )

    original = client.app.state.http
    upstream = _install_transport(client, handler)
    registry = client.app.state.registry
    registry["good"] = Source(
        id="good", name="Good", url="https://up.example/{z}/{x}/{y}.png", max_zoom=2
    )
    registry["bad500"] = Source(
        id="bad500", name="Bad500", url="https://up.example/bad500/{z}/{x}/{y}.png"
    )
    registry["bad404"] = Source(
        id="bad404", name="Bad404", url="https://up.example/bad404/{z}/{x}/{y}.png"
    )
    registry["text"] = Source(
        id="text", name="Text", url="https://up.example/text/{z}/{x}/{y}.png"
    )
    registry["badurl"] = Source(id="badurl", name="BadUrl", url="https://up.example/{nope}")

    try:
        first = client.get("/tiles/good/1/0/0")
        assert first.status_code == 200
        assert first.headers["x-woyou-cache"] == "miss"
        assert first.headers["cache-control"] == "public, max-age=86400"
        assert first.content == b"png-bytes"

        second = client.get("/tiles/good/1/0/0")
        assert second.status_code == 200
        assert second.headers["x-woyou-cache"] == "hit"
        assert len(calls) == 1

        assert client.get("/tiles/unknown/0/0/0").status_code == 404
        assert client.get("/tiles/good/-1/0/0").status_code == 400
        assert client.get("/tiles/good/1/2/0").status_code == 400
        assert client.get("/tiles/good/3/0/0").status_code == 204
        assert client.get("/tiles/bad500/0/0/0").status_code == 502
        assert client.get("/tiles/bad404/0/0/0").status_code == 502
        assert client.get("/tiles/badurl/0/0/0").status_code == 500

        text = client.get("/tiles/text/0/0/0")
        assert text.status_code == 200
        assert text.headers["content-type"] == "image/png"
    finally:
        client.app.state.http = original
        asyncio.run(upstream.aclose())
