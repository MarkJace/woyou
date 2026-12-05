"""瓦片请求指标。

只保留最近若干个样本，够本地工具看热缓存命中与上游延迟，不做长期存储。
计数与延迟都通过锁保护：TestClient 的请求可能来自不同线程。
"""

from __future__ import annotations

import threading
import time
from collections import deque
from typing import Any


def _percentile(values: list[float], ratio: float) -> float | None:
    if not values:
        return None
    ordered = sorted(values)
    index = int(round(ratio * (len(ordered) - 1)))
    return round(ordered[max(0, min(len(ordered) - 1, index))], 1)


def _average(values: list[float]) -> float | None:
    if not values:
        return None
    return round(sum(values) / len(values), 1)


class TileMetrics:
    """进程级瓦片统计：命中率、热缓存耗时、上游耗时与预取数量。"""

    def __init__(self, window: int = 256):
        self._lock = threading.Lock()
        self._window = window
        self.started_at = time.time()
        self.hits = 0
        self.misses = 0
        self.upstream_ok = 0
        self.upstream_errors = 0
        self.bytes_served = 0
        self.bytes_upstream = 0
        self.prefetch_ok = 0
        self.prefetch_errors = 0
        self._hit_ms: deque[float] = deque(maxlen=window)
        self._upstream_ms: deque[float] = deque(maxlen=window)

    def record_hit(self, elapsed_ms: float, size: int) -> None:
        with self._lock:
            self.hits += 1
            self.bytes_served += max(0, size)
            self._hit_ms.append(round(float(elapsed_ms), 3))

    def record_miss(self) -> None:
        with self._lock:
            self.misses += 1

    def record_upstream(self, ok: bool, elapsed_ms: float, size: int) -> None:
        with self._lock:
            if ok:
                self.upstream_ok += 1
                self.bytes_upstream += max(0, size)
                self._upstream_ms.append(round(float(elapsed_ms), 3))
            else:
                self.upstream_errors += 1

    def record_prefetch(self, ok: bool) -> None:
        with self._lock:
            if ok:
                self.prefetch_ok += 1
            else:
                self.prefetch_errors += 1

    def snapshot(self) -> dict[str, Any]:
        with self._lock:
            hits = self.hits
            misses = self.misses
            total = hits + misses
            hit_ms = list(self._hit_ms)
            upstream_ms = list(self._upstream_ms)
            return {
                "hits": hits,
                "misses": misses,
                "hit_rate": round(hits / total, 3) if total else None,
                "upstream_ok": self.upstream_ok,
                "upstream_errors": self.upstream_errors,
                "bytes_served": self.bytes_served,
                "bytes_upstream": self.bytes_upstream,
                "prefetch_ok": self.prefetch_ok,
                "prefetch_errors": self.prefetch_errors,
                "hot_avg_ms": _average(hit_ms),
                "hot_p95_ms": _percentile(hit_ms, 0.95),
                "upstream_avg_ms": _average(upstream_ms),
                "upstream_p95_ms": _percentile(upstream_ms, 0.95),
                "samples": len(hit_ms) + len(upstream_ms),
                "uptime_seconds": round(max(0.0, time.time() - self.started_at), 1),
            }
