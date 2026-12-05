"""基于 MBTiles 的瓦片缓存。

一个数据源一个 MBTiles 文件。缓存按“逻辑大小”（tile_data 总和）裁剪，
同时用全局预算约束磁盘占用：删除后执行 VACUUM + WAL checkpoint，
否则 SQLite 只释放页、不缩小文件。
"""

from __future__ import annotations

import logging
import re
import sqlite3
import tempfile
import threading
import time
from contextlib import closing
from datetime import UTC, date, datetime, timedelta
from pathlib import Path
from typing import Any

log = logging.getLogger(__name__)

MIN_CACHE_BYTES = 64 * 1024 * 1024
_ACCESS_REFRESH_SECONDS = 3600  # 访问时间最多每小时写一次，避免每次命中都产生 WAL

_SCHEMA = """
CREATE TABLE IF NOT EXISTS tiles (
    zoom_level   INTEGER NOT NULL,
    tile_column  INTEGER NOT NULL,
    tile_row     INTEGER NOT NULL,
    tile_data    BLOB NOT NULL,
    content_type TEXT NOT NULL DEFAULT 'image/png',
    accessed_at  INTEGER NOT NULL,
    PRIMARY KEY (zoom_level, tile_column, tile_row)
);
CREATE INDEX IF NOT EXISTS idx_tiles_accessed ON tiles(accessed_at);
CREATE TABLE IF NOT EXISTS metadata (
    name  TEXT PRIMARY KEY,
    value TEXT
);
"""

_MIME_BY_FORMAT = {
    "png": "image/png",
    "jpg": "image/jpeg",
    "jpeg": "image/jpeg",
    "webp": "image/webp",
}

_DATE_SUFFIX = re.compile(r"@(\d{4}-\d{2}-\d{2})$")


def _tms_row(z: int, y: int) -> int:
    return (1 << z) - 1 - y


def _iso(ts: int | None) -> str | None:
    if not ts:
        return None
    return datetime.fromtimestamp(int(ts), UTC).isoformat(timespec="seconds")


class TileCache:
    """单个数据源的 MBTiles 缓存。"""

    def __init__(
        self, path: Path, max_bytes: int, name: str = "", on_write=None
    ):
        self.path = Path(path)
        self.max_bytes = max(MIN_CACHE_BYTES, int(max_bytes))
        self.name = name or self.path.stem
        self.on_write = on_write
        self._lock = threading.Lock()
        self._writes = 0
        self.path.parent.mkdir(parents=True, exist_ok=True)
        self._init()

    def _connect(self) -> sqlite3.Connection:
        conn = sqlite3.connect(str(self.path), timeout=10)
        conn.row_factory = sqlite3.Row
        conn.execute("PRAGMA journal_mode=WAL")
        conn.execute("PRAGMA synchronous=NORMAL")
        # VACUUM 需要可写的临时目录；某些环境默认目录不可写。
        tmp = tempfile.gettempdir().replace("'", "''")
        try:
            conn.execute(f"PRAGMA temp_store_directory='{tmp}'")
        except sqlite3.Error:
            pass
        return conn

    @staticmethod
    def _connect_readonly(path: Path) -> sqlite3.Connection:
        uri = f"{Path(path).resolve().as_uri()}?mode=ro"
        conn = sqlite3.connect(uri, uri=True, timeout=5)
        conn.row_factory = sqlite3.Row
        return conn

    def _init(self) -> None:
        with self._connect() as conn:
            conn.executescript(_SCHEMA)
            conn.execute(
                "INSERT OR IGNORE INTO metadata(name, value) VALUES('name', ?)", (self.name,)
            )
            conn.execute(
                "INSERT OR IGNORE INTO metadata(name, value) VALUES('format', 'mixed')"
            )

    def get(self, z: int, x: int, y: int) -> tuple[bytes, str] | None:
        row = None
        now = int(time.time())
        with self._connect() as conn:
            row = conn.execute(
                "SELECT tile_data, content_type, accessed_at FROM tiles "
                "WHERE zoom_level=? AND tile_column=? AND tile_row=?",
                (z, x, _tms_row(z, y)),
            ).fetchone()
            if row is not None and now - int(row["accessed_at"] or 0) >= _ACCESS_REFRESH_SECONDS:
                conn.execute(
                    "UPDATE tiles SET accessed_at=? "
                    "WHERE zoom_level=? AND tile_column=? AND tile_row=?",
                    (now, z, x, _tms_row(z, y)),
                )
        if row is None:
            return None
        return bytes(row["tile_data"]), row["content_type"] or "image/png"

    def has(self, z: int, x: int, y: int) -> bool:
        """只判断是否存在，供视口预取跳过已缓存瓦片，不读 BLOB。"""
        try:
            with closing(self._connect_readonly(self.path)) as conn:
                row = conn.execute(
                    "SELECT 1 FROM tiles WHERE zoom_level=? AND tile_column=? AND tile_row=? LIMIT 1",
                    (z, x, _tms_row(z, y)),
                ).fetchone()
        except sqlite3.Error:
            return False
        return row is not None

    def put(self, z: int, x: int, y: int, data: bytes, content_type: str) -> None:
        now = int(time.time())
        with self._lock, self._connect() as conn:
            conn.execute(
                "INSERT OR REPLACE INTO tiles"
                "(zoom_level, tile_column, tile_row, tile_data, content_type, accessed_at) "
                "VALUES(?, ?, ?, ?, ?, ?)",
                (z, x, _tms_row(z, y), data, content_type, now),
            )
            self._writes += 1
        if self._writes % 100 == 0:
            self.maintain()
        if self.on_write is not None and self._writes % 200 == 0:
            self.on_write()

    def logical_bytes(self) -> int:
        with closing(self._connect_readonly(self.path)) as conn:
            row = conn.execute(
                "SELECT COALESCE(SUM(LENGTH(tile_data)), 0) FROM tiles"
            ).fetchone()
        return int(row[0]) if row else 0

    def file_bytes(self) -> int:
        total = 0
        for suffix in ("", "-wal", "-shm"):
            candidate = Path(str(self.path) + suffix)
            try:
                total += candidate.stat().st_size
            except OSError:
                continue
        return total

    def maintain(self) -> None:
        """超过配额时裁剪；磁盘明显大于逻辑大小时回收空页。"""
        try:
            logical = self.logical_bytes()
            if logical > self.max_bytes:
                self.prune()
            elif self.file_bytes() > int(self.max_bytes * 1.15):
                self.vacuum()
        except sqlite3.Error as exc:  # 缓存维护失败不应该影响瓦片请求
            log.warning("缓存维护失败 %s：%s", self.name, exc)

    def prune(self, target_bytes: int | None = None) -> int:
        """按访问时间从旧到新删除，直到逻辑大小不超过目标值。返回释放的字节数。"""
        target = int(target_bytes if target_bytes is not None else self.max_bytes * 0.85)
        freed = 0
        with self._lock, self._connect() as conn:
            row = conn.execute(
                "SELECT COALESCE(SUM(LENGTH(tile_data)), 0) FROM tiles"
            ).fetchone()
            size = int(row[0]) if row else 0
            while size > target:
                rows = conn.execute(
                    "SELECT rowid, LENGTH(tile_data) FROM tiles "
                    "ORDER BY accessed_at ASC LIMIT 200"
                ).fetchall()
                if not rows:
                    break
                rowids = [r["rowid"] for r in rows]
                chunk = sum(int(r[1]) for r in rows)
                conn.executemany("DELETE FROM tiles WHERE rowid=?", [(i,) for i in rowids])
                size -= chunk
                freed += chunk
            conn.commit()
            if freed:
                self._reclaim(conn)
        return freed

    def trim(self, keep_ratio: float = 0.7) -> int:
        """保留最近访问的一部分数据，供全局预算收缩使用。"""
        logical = self.logical_bytes()
        return self.prune(target_bytes=max(0, int(logical * keep_ratio)))

    def vacuum(self) -> None:
        with self._lock, self._connect() as conn:
            self._reclaim(conn)

    @staticmethod
    def _reclaim(conn: sqlite3.Connection) -> None:
        try:
            conn.commit()
            conn.execute("VACUUM")
            conn.execute("PRAGMA wal_checkpoint(TRUNCATE)")
        except sqlite3.Error as exc:
            log.debug("VACUUM 跳过：%s", exc)

    def stats(self) -> dict[str, Any]:
        try:
            with closing(self._connect_readonly(self.path)) as conn:
                row = conn.execute(
                    "SELECT COUNT(*), COALESCE(SUM(LENGTH(tile_data)), 0), "
                    "MIN(accessed_at), MAX(accessed_at) FROM tiles"
                ).fetchone()
            tiles = int(row[0]) if row else 0
            size = int(row[1]) if row else 0
            oldest = row[2] if row else None
            newest = row[3] if row else None
        except sqlite3.Error:
            tiles, size, oldest, newest = 0, 0, None, None
        return {
            "source": self.name,
            "tiles": tiles,
            "bytes": size,
            "max_bytes": self.max_bytes,
            "oldest_accessed": _iso(oldest),
            "last_accessed": _iso(newest),
        }


class CacheManager:
    def __init__(self, root: Path, total_max_bytes: int):
        self.root = Path(root)
        self.root.mkdir(parents=True, exist_ok=True)
        self.budget_bytes = max(MIN_CACHE_BYTES, int(total_max_bytes))
        self._caches: dict[str, TileCache] = {}
        self._lock = threading.Lock()
        self._last_budget_check = 0.0

    @staticmethod
    def _safe(name: str) -> str:
        return re.sub(r"[^a-zA-Z0-9_.@-]", "_", name)

    @property
    def per_source_max(self) -> int:
        return max(MIN_CACHE_BYTES, self.budget_bytes // 4)

    def get(self, key: str) -> TileCache:
        safe = self._safe(key)
        with self._lock:
            cache = self._caches.get(safe)
            if cache is None:
                cache = TileCache(
                    self.root / f"{safe}.mbtiles",
                    self.per_source_max,
                    safe,
                    on_write=self._note_write,
                )
                self._caches[safe] = cache
            return cache

    def _note_write(self) -> None:
        """单个源每写入 200 张后触发一次全局预算检查，最多 30 秒一次。"""
        now = time.monotonic()
        if now - self._last_budget_check < 30:
            return
        self._last_budget_check = now
        if self.total_disk_bytes() > self.budget_bytes:
            self.enforce_budget()

    def set_budget(self, total_bytes: int) -> int:
        """更新总预算，按新预算调整各源上限，并立即收缩超额部分。"""
        self.budget_bytes = max(MIN_CACHE_BYTES, int(total_bytes))
        for cache in list(self._caches.values()):
            cache.max_bytes = self.per_source_max
        return self.enforce_budget()

    def _iter_files(self) -> list[Path]:
        return sorted(self.root.glob("*.mbtiles"))

    @staticmethod
    def _file_bytes(path: Path) -> int:
        total = 0
        for suffix in ("", "-wal", "-shm"):
            candidate = Path(str(path) + suffix)
            try:
                total += candidate.stat().st_size
            except OSError:
                continue
        return total

    def total_disk_bytes(self) -> int:
        return sum(self._file_bytes(path) for path in self._iter_files())

    def _read_stats(self, path: Path) -> dict[str, Any]:
        try:
            with closing(TileCache._connect_readonly(path)) as conn:
                row = conn.execute(
                    "SELECT COUNT(*), COALESCE(SUM(LENGTH(tile_data)), 0), "
                    "MIN(accessed_at), MAX(accessed_at) FROM tiles"
                ).fetchone()
            tiles = int(row[0]) if row else 0
            size = int(row[1]) if row else 0
            oldest = row[2] if row else None
            newest = row[3] if row else None
        except sqlite3.Error:
            tiles, size, oldest, newest = 0, 0, None, None
        return {
            "tiles": tiles,
            "bytes": size,
            "max_bytes": self.per_source_max,
            "oldest_accessed": _iso(oldest),
            "last_accessed": _iso(newest),
        }

    def stats(self) -> dict[str, Any]:
        """扫描数据目录，统计所有缓存文件（包含当前进程尚未打开的历史文件）。"""
        entries: list[dict[str, Any]] = []
        for path in self._iter_files():
            key = path.stem
            with self._lock:
                cache = self._caches.get(key)
            info = cache.stats() if cache is not None else self._read_stats(path)
            info.update(
                {
                    "key": key,
                    "source": key.split("@", 1)[0],
                    "disk_bytes": self._file_bytes(path),
                }
            )
            entries.append(info)
        entries.sort(key=lambda item: item["disk_bytes"], reverse=True)
        return {
            "total_bytes": sum(item["bytes"] for item in entries),
            "total_disk_bytes": sum(item["disk_bytes"] for item in entries),
            "total_tiles": sum(item["tiles"] for item in entries),
            "budget_bytes": self.budget_bytes,
            "budget_mb": round(self.budget_bytes / (1024 * 1024)),
            "data_dir": str(self.root),
            "sources": entries,
        }

    def clear(self, key: str) -> int:
        """删除一个缓存文件（含 WAL/SHM），返回释放的磁盘字节数。"""
        safe = self._safe(key)
        path = self.root / f"{safe}.mbtiles"
        if not path.exists():
            return 0
        freed = self._file_bytes(path)
        with self._lock:
            self._caches.pop(safe, None)
        for suffix in ("", "-wal", "-shm"):
            try:
                Path(str(path) + suffix).unlink(missing_ok=True)
            except OSError as exc:
                log.warning("删除缓存失败 %s%s：%s", safe, suffix, exc)
        return freed

    def clear_all(self) -> int:
        freed = 0
        for path in self._iter_files():
            freed += self.clear(path.stem)
        return freed

    def cleanup_expired(self, days: int = 3) -> list[str]:
        """删除按日期命名的旧缓存（例如 gibs-clouds@2026-11-10）。"""
        cutoff = datetime.now(UTC).date() - timedelta(days=max(1, days))
        removed: list[str] = []
        for path in self._iter_files():
            match = _DATE_SUFFIX.search(path.stem)
            if not match:
                continue
            try:
                day = date.fromisoformat(match.group(1))
            except ValueError:
                continue
            if day < cutoff:
                self.clear(path.stem)
                removed.append(path.stem)
        return removed

    def enforce_budget(self) -> int:
        """按总预算收缩：优先裁剪最大的缓存，直到降到预算的 90% 以下。"""
        total = self.total_disk_bytes()
        if total <= self.budget_bytes:
            return 0
        freed = 0
        for _ in range(64):
            if total <= int(self.budget_bytes * 0.9):
                break
            files = sorted(
                ((self._file_bytes(path), path) for path in self._iter_files()),
                reverse=True,
            )
            if not files:
                break
            _, path = files[0]
            before = self._file_bytes(path)
            self.get(path.stem).trim(0.7)
            after = self._file_bytes(path)
            if after >= before:
                break
            freed += before - after
            total = self.total_disk_bytes()
        return freed
