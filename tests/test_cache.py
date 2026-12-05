"""缓存裁剪、过期清理与重启后统计。"""

from __future__ import annotations

from datetime import UTC, datetime, timedelta

from woyou.tiles.cache import CacheManager, TileCache


def test_prune_removes_oldest_tiles(tmp_path) -> None:
    cache = TileCache(tmp_path / "cache.mbtiles", 64 * 1024 * 1024)
    for index in range(300):
        cache.put(6, index % 20, index // 20, b"x" * 8192, "image/png")

    before = cache.logical_bytes()
    cache.prune(target_bytes=1024 * 1024)
    after = cache.logical_bytes()

    assert after < before
    assert after <= 1024 * 1024
    assert cache.stats()["tiles"] < 300
    assert cache.file_bytes() > 0


def test_cleanup_expired_date_caches(tmp_path) -> None:
    today = datetime.now(UTC).date()
    old = tmp_path / f"gibs-clouds@{today - timedelta(days=6)}.mbtiles"
    recent = tmp_path / f"gibs-clouds@{today}.mbtiles"
    old.write_bytes(b"old")
    recent.write_bytes(b"new")

    manager = CacheManager(tmp_path, 64 * 1024 * 1024)
    removed = manager.cleanup_expired(days=3)

    assert old.stem in removed
    assert not old.exists()
    assert recent.exists()


def test_stats_survive_restart(tmp_path) -> None:
    first = CacheManager(tmp_path, 64 * 1024 * 1024)
    first.get("demo").put(2, 1, 1, b"tile", "image/png")

    second = CacheManager(tmp_path, 64 * 1024 * 1024)
    stats = second.stats()
    assert stats["total_tiles"] == 1
    assert stats["sources"][0]["key"] == "demo"
    assert stats["sources"][0]["disk_bytes"] > 0


def test_global_budget_checked_after_source_write_burst(tmp_path, monkeypatch) -> None:
    manager = CacheManager(tmp_path, 64 * 1024 * 1024)
    cache = manager.get("demo")
    calls: list[int] = []
    monkeypatch.setattr(manager, "enforce_budget", lambda: calls.append(1) or 0)
    monkeypatch.setattr(manager, "total_disk_bytes", lambda: manager.budget_bytes + 1)

    for index in range(200):
        cache.put(6, index, 0, b"x" * 16, "image/png")

    assert calls == [1]
