"""导出任务生命周期：取消、删除保护、启动清理。"""

from __future__ import annotations

import asyncio
import os
import time

from fastapi.testclient import TestClient

import woyou.app as app_module
from woyou.api import export as export_api
from woyou.app import create_app
from woyou.config import Settings

BODY = {
    "west": 0,
    "south": 0,
    "east": 1,
    "north": 1,
    "min_zoom": 1,
    "max_zoom": 1,
    "sources": ["eox-s2cloudless-2024"],
}


def _app(tmp_path, monkeypatch):
    async def fake_probe(client, source, user_agent="", timeout=5.0, data_dir=None):
        return {"id": source.id, "ok": True, "latency_ms": 1.0, "error": None}

    monkeypatch.setattr(app_module, "probe_source", fake_probe)
    return create_app(Settings(data_dir=tmp_path / "data", cache_max_mb=64))


def _wait(client: TestClient, job_id: str, timeout: float = 10.0) -> dict:
    deadline = time.time() + timeout
    while time.time() < deadline:
        job = client.get(f"/api/v1/export/{job_id}").json()
        if job["status"] != "running":
            return job
        time.sleep(0.02)
    raise AssertionError("导出任务未在超时内结束")


def test_cancel_running_export(tmp_path, monkeypatch) -> None:
    async def slow_download(app, source, z, x, y):
        await asyncio.sleep(0.2)
        return b"tile", "image/png"

    monkeypatch.setattr(export_api, "_download_tile", slow_download)
    with TestClient(_app(tmp_path, monkeypatch)) as client:
        created = client.post("/api/v1/export", json=BODY)
        assert created.status_code == 200
        job_id = created.json()["id"]

        cancelled = client.post(f"/api/v1/export/{job_id}/cancel")
        assert cancelled.status_code == 200
        job = _wait(client, job_id)
        assert job["status"] == "cancelled"
        assert job["cancelling"] is False

        deleted = client.delete(f"/api/v1/export/{job_id}")
        assert deleted.status_code == 200


def test_delete_running_export_is_rejected(tmp_path, monkeypatch) -> None:
    async def slow_download(app, source, z, x, y):
        await asyncio.sleep(0.4)
        return b"tile", "image/png"

    monkeypatch.setattr(export_api, "_download_tile", slow_download)
    with TestClient(_app(tmp_path, monkeypatch)) as client:
        created = client.post("/api/v1/export", json=BODY)
        job_id = created.json()["id"]
        assert client.delete(f"/api/v1/export/{job_id}").status_code == 409
        client.post(f"/api/v1/export/{job_id}/cancel")
        assert _wait(client, job_id)["status"] == "cancelled"


def test_startup_sweeps_stale_exports(tmp_path) -> None:
    data_dir = tmp_path / "data"
    exports = data_dir / "exports"
    old_dir = exports / "old-job"
    old_dir.mkdir(parents=True)
    (old_dir / "partial.mbtiles").write_bytes(b"x")
    old_zip = exports / "woyou-offline-old.zip"
    old_zip.write_bytes(b"x")
    old_time = time.time() - 7 * 3600
    for path in (old_dir, old_zip):
        os.utime(path, (old_time, old_time))

    app = create_app(Settings(data_dir=data_dir, cache_max_mb=64))
    with TestClient(app) as client:
        assert client.get("/healthz").status_code == 200

    assert not old_dir.exists()
    assert not old_zip.exists()
