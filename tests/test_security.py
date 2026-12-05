"""本地服务安全边界：Host / Origin / 响应头 / 图片代理逐跳校验。"""

from __future__ import annotations

import asyncio

import httpx
from fastapi.testclient import TestClient

from woyou.api import place as place_module
from woyou.app import create_app
from woyou.config import Settings


def _client(tmp_path) -> TestClient:
    app = create_app(Settings(data_dir=tmp_path / "data", cache_max_mb=64))
    return TestClient(app)


def test_rejects_foreign_host(tmp_path) -> None:
    with _client(tmp_path) as client:
        assert client.get("/healthz").status_code == 200
        response = client.get("/healthz", headers={"host": "evil.example"})
        assert response.status_code == 400


def test_blocks_cross_origin_writes(tmp_path) -> None:
    body = {"lat": 30.2, "lon": 120.1, "zoom": 12, "title": "西湖"}
    with _client(tmp_path) as client:
        blocked = client.post(
            "/api/v1/bookmarks",
            json=body,
            headers={"origin": "https://evil.example"},
        )
        assert blocked.status_code == 403

        blocked_site = client.post(
            "/api/v1/bookmarks",
            json=body,
            headers={"sec-fetch-site": "cross-site"},
        )
        assert blocked_site.status_code == 403

        allowed = client.post(
            "/api/v1/bookmarks",
            json=body,
            headers={"origin": "http://testserver"},
        )
        assert allowed.status_code == 201


def test_security_headers(tmp_path) -> None:
    with _client(tmp_path) as client:
        response = client.get("/healthz")
        assert response.headers["x-content-type-options"] == "nosniff"
        assert response.headers["x-frame-options"] == "DENY"
        assert response.headers["referrer-policy"] == "no-referrer"
        assert "geolocation=()" in response.headers["permissions-policy"]


def test_image_proxy_rejects_redirect_to_unknown_host() -> None:
    requested: list[str] = []

    def handler(request: httpx.Request) -> httpx.Response:
        requested.append(str(request.url))
        if request.url.path == "/start":
            return httpx.Response(
                302,
                headers={"location": "https://evil.example/pixel.png"},
            )
        return httpx.Response(
            200,
            headers={"content-type": "image/png"},
            content=b"image-bytes",
        )

    async def run():
        async with httpx.AsyncClient(
            transport=httpx.MockTransport(handler), follow_redirects=True
        ) as client:
            return await place_module._fetch_image(
                client, "https://tu.zhongwen.wiki/start"
            )

    assert asyncio.run(run()) is None
    assert requested == ["https://tu.zhongwen.wiki/start"]


def test_image_proxy_follows_allowed_redirect() -> None:
    def handler(request: httpx.Request) -> httpx.Response:
        if request.url.path == "/start":
            return httpx.Response(
                302,
                headers={"location": "https://upload.wikimedia.org/ok.png"},
            )
        assert request.url.host == "upload.wikimedia.org"
        return httpx.Response(
            200,
            headers={"content-type": "image/png"},
            content=b"image-bytes",
        )

    async def run():
        async with httpx.AsyncClient(transport=httpx.MockTransport(handler)) as client:
            return await place_module._fetch_image(
                client, "https://commons.wikimedia.org/start"
            )

    assert asyncio.run(run()) == (b"image-bytes", "image/png")
