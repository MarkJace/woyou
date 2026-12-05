"""SQLite 数据层：设置、搜索缓存、数据源健康、收藏与足迹。"""

from __future__ import annotations

import json
import sqlite3
import threading
from collections.abc import Iterator
from contextlib import contextmanager
from datetime import UTC, datetime
from pathlib import Path
from typing import Any

SCHEMA_VERSION = 2

_SCHEMA = """
CREATE TABLE IF NOT EXISTS settings (
    key   TEXT PRIMARY KEY,
    value TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS search_cache (
    query      TEXT PRIMARY KEY,
    result     TEXT NOT NULL,
    created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS source_health (
    source_id  TEXT PRIMARY KEY,
    ok         INTEGER NOT NULL,
    latency_ms REAL,
    checked_at TEXT NOT NULL,
    error      TEXT
);

CREATE TABLE IF NOT EXISTS bookmarks (
    id         INTEGER PRIMARY KEY AUTOINCREMENT,
    lat        REAL NOT NULL,
    lon        REAL NOT NULL,
    zoom       REAL NOT NULL DEFAULT 8,
    title      TEXT NOT NULL DEFAULT '',
    note       TEXT NOT NULL DEFAULT '',
    created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS visits (
    id         INTEGER PRIMARY KEY AUTOINCREMENT,
    lat        REAL NOT NULL,
    lon        REAL NOT NULL,
    zoom       REAL NOT NULL DEFAULT 8,
    visited_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_bookmarks_created ON bookmarks(created_at DESC);
CREATE INDEX IF NOT EXISTS idx_visits_visited ON visits(visited_at DESC);
"""

# 足迹表只保留最近这么多条，避免长期使用后无限增长。
MAX_VISITS = 2000


def _now() -> str:
    return datetime.now(UTC).isoformat(timespec="seconds")


def _connect(path: Path) -> sqlite3.Connection:
    conn = sqlite3.connect(str(path), timeout=10)
    conn.row_factory = sqlite3.Row
    conn.execute("PRAGMA journal_mode=WAL")
    conn.execute("PRAGMA synchronous=NORMAL")
    return conn


@contextmanager
def _open(path: Path) -> Iterator[sqlite3.Connection]:
    """打开连接、提交并关闭；避免长连接与文件描述符泄漏。"""
    conn = _connect(path)
    try:
        with conn:
            yield conn
    finally:
        conn.close()


class Database:
    def __init__(self, path: Path):
        self.path = Path(path)
        self.path.parent.mkdir(parents=True, exist_ok=True)
        self._lock = threading.Lock()
        self._init()

    def _init(self) -> None:
        with _open(self.path) as conn:
            conn.executescript(_SCHEMA)
            version = conn.execute("PRAGMA user_version").fetchone()[0]
            if version < SCHEMA_VERSION:
                conn.execute(f"PRAGMA user_version={SCHEMA_VERSION}")

    # ---- settings -----------------------------------------------------
    def get_setting(self, key: str, default: Any = None) -> Any:
        with _open(self.path) as conn:
            row = conn.execute("SELECT value FROM settings WHERE key=?", (key,)).fetchone()
        if row is None:
            return default
        try:
            return json.loads(row["value"])
        except (TypeError, ValueError):
            return row["value"]

    def set_setting(self, key: str, value: Any) -> None:
        payload = json.dumps(value, ensure_ascii=False)
        with self._lock, _open(self.path) as conn:
            conn.execute(
                "INSERT INTO settings(key, value) VALUES(?, ?) "
                "ON CONFLICT(key) DO UPDATE SET value=excluded.value",
                (key, payload),
            )

    # ---- search cache -------------------------------------------------
    def cache_search(self, query: str, result: Any) -> None:
        with self._lock, _open(self.path) as conn:
            conn.execute(
                "INSERT INTO search_cache(query, result, created_at) VALUES(?, ?, ?) "
                "ON CONFLICT(query) DO UPDATE SET result=excluded.result, "
                "created_at=excluded.created_at",
                (query, json.dumps(result, ensure_ascii=False), _now()),
            )

    def get_cached_search(self, query: str, max_age_seconds: int = 86400) -> Any | None:
        with _open(self.path) as conn:
            row = conn.execute(
                "SELECT result, created_at FROM search_cache WHERE query=?", (query,)
            ).fetchone()
        if row is None:
            return None
        try:
            created = datetime.fromisoformat(row["created_at"])
        except ValueError:
            return None
        age = (datetime.now(UTC) - created).total_seconds()
        if age > max_age_seconds:
            return None
        try:
            return json.loads(row["result"])
        except (TypeError, ValueError):
            return None

    def prune_search_cache(self, max_age_seconds: int = 30 * 86400) -> int:
        """删除过期的搜索缓存，返回删除条数。"""
        cutoff = datetime.fromtimestamp(
            datetime.now(UTC).timestamp() - max_age_seconds, UTC
        ).isoformat(timespec="seconds")
        with self._lock, _open(self.path) as conn:
            cursor = conn.execute("DELETE FROM search_cache WHERE created_at < ?", (cutoff,))
            return int(cursor.rowcount or 0)

    # ---- source health ------------------------------------------------
    def upsert_health(
        self, source_id: str, ok: bool, latency_ms: float | None, error: str | None = None
    ) -> None:
        with self._lock, _open(self.path) as conn:
            conn.execute(
                "INSERT INTO source_health(source_id, ok, latency_ms, checked_at, error) "
                "VALUES(?, ?, ?, ?, ?) "
                "ON CONFLICT(source_id) DO UPDATE SET ok=excluded.ok, "
                "latency_ms=excluded.latency_ms, checked_at=excluded.checked_at, "
                "error=excluded.error",
                (source_id, int(ok), latency_ms, _now(), error),
            )

    def list_health(self) -> list[dict[str, Any]]:
        with _open(self.path) as conn:
            rows = conn.execute("SELECT * FROM source_health").fetchall()
        return [dict(row) for row in rows]

    # ---- bookmarks ----------------------------------------------------
    def add_bookmark(
        self, lat: float, lon: float, zoom: float = 8, title: str = "", note: str = ""
    ) -> dict[str, Any]:
        with self._lock, _open(self.path) as conn:
            cursor = conn.execute(
                "INSERT INTO bookmarks(lat, lon, zoom, title, note, created_at) "
                "VALUES(?, ?, ?, ?, ?, ?)",
                (lat, lon, zoom, title, note, _now()),
            )
            row = conn.execute(
                "SELECT * FROM bookmarks WHERE id=?", (cursor.lastrowid,)
            ).fetchone()
        return dict(row)

    def get_bookmark(self, bookmark_id: int) -> dict[str, Any] | None:
        with _open(self.path) as conn:
            row = conn.execute("SELECT * FROM bookmarks WHERE id=?", (bookmark_id,)).fetchone()
        return dict(row) if row else None

    def list_bookmarks(self) -> list[dict[str, Any]]:
        with _open(self.path) as conn:
            rows = conn.execute(
                "SELECT * FROM bookmarks ORDER BY created_at DESC, id DESC"
            ).fetchall()
        return [dict(row) for row in rows]

    def update_bookmark(self, bookmark_id: int, fields: dict[str, Any]) -> dict[str, Any] | None:
        allowed = {"lat", "lon", "zoom", "title", "note"}
        values = {key: value for key, value in fields.items() if key in allowed and value is not None}
        if not values:
            return self.get_bookmark(bookmark_id)
        assignments = ", ".join(f"{key}=?" for key in values)
        with self._lock, _open(self.path) as conn:
            conn.execute(
                f"UPDATE bookmarks SET {assignments} WHERE id=?",
                (*values.values(), bookmark_id),
            )
            row = conn.execute(
                "SELECT * FROM bookmarks WHERE id=?", (bookmark_id,)
            ).fetchone()
        return dict(row) if row else None

    def delete_bookmark(self, bookmark_id: int) -> bool:
        with self._lock, _open(self.path) as conn:
            cursor = conn.execute("DELETE FROM bookmarks WHERE id=?", (bookmark_id,))
            return bool(cursor.rowcount)

    def delete_bookmarks(self, bookmark_ids: list[int]) -> int:
        """批量删除收藏，返回实际删除数量。"""
        ids = sorted({int(item) for item in bookmark_ids if int(item) > 0})
        if not ids:
            return 0
        placeholders = ", ".join("?" for _ in ids)
        with self._lock, _open(self.path) as conn:
            cursor = conn.execute(
                f"DELETE FROM bookmarks WHERE id IN ({placeholders})", ids
            )
            return int(cursor.rowcount or 0)

    # ---- visits -------------------------------------------------------
    def add_visit(
        self,
        lat: float,
        lon: float,
        zoom: float = 8,
        dedupe_seconds: int = 300,
        dedupe_degrees: float = 0.002,
    ) -> dict[str, Any]:
        """记录一次足迹；与上一条很近且很新时只刷新时间，避免拖拽刷屏。"""
        with self._lock, _open(self.path) as conn:
            last = conn.execute(
                "SELECT * FROM visits ORDER BY visited_at DESC, id DESC LIMIT 1"
            ).fetchone()
            now = _now()
            if last is not None:
                close = (
                    abs(float(last["lat"]) - lat) <= dedupe_degrees
                    and abs(float(last["lon"]) - lon) <= dedupe_degrees
                )
                if close:
                    try:
                        age = (
                            datetime.now(UTC)
                            - datetime.fromisoformat(last["visited_at"])
                        ).total_seconds()
                    except ValueError:
                        age = dedupe_seconds + 1
                    if age <= dedupe_seconds:
                        conn.execute(
                            "UPDATE visits SET visited_at=?, zoom=? WHERE id=?",
                            (now, zoom, last["id"]),
                        )
                        return {**dict(last), "visited_at": now, "zoom": zoom, "deduped": True}
            cursor = conn.execute(
                "INSERT INTO visits(lat, lon, zoom, visited_at) VALUES(?, ?, ?, ?)",
                (lat, lon, zoom, now),
            )
            conn.execute(
                "DELETE FROM visits WHERE id NOT IN "
                "(SELECT id FROM visits ORDER BY visited_at DESC, id DESC LIMIT ?)",
                (MAX_VISITS,),
            )
            row = conn.execute("SELECT * FROM visits WHERE id=?", (cursor.lastrowid,)).fetchone()
        return {**dict(row), "deduped": False}

    def list_visits(self, limit: int = 200) -> list[dict[str, Any]]:
        with _open(self.path) as conn:
            rows = conn.execute(
                "SELECT * FROM visits ORDER BY visited_at DESC, id DESC LIMIT ?", (limit,)
            ).fetchall()
        return [dict(row) for row in rows]

    def clear_visits(self) -> int:
        with self._lock, _open(self.path) as conn:
            cursor = conn.execute("DELETE FROM visits")
            return int(cursor.rowcount or 0)
