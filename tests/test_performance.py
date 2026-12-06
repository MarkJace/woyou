"""性能预算与发布元数据：静态资产上限、瓦片指标、project.urls。"""

from __future__ import annotations

import tomllib
from pathlib import Path

from woyou.tiles.metrics import TileMetrics

ROOT = Path(__file__).resolve().parents[1]
STATIC = ROOT / "woyou" / "static"

KIB = 1024
# 预算按未压缩体积计算：本地服务不经过 CDN，浏览器直接读文件。
MAX_SINGLE_JS = 128 * KIB
MAX_TOTAL_JS = 224 * KIB
MAX_CSS = 60 * KIB
MAX_TEMPLATE = 40 * KIB
MAX_INITIAL_SHELL = 1280 * KIB
MAX_RIVERS = 6 * 1024 * KIB
MAX_VOLCANOES = 64 * KIB
MAX_LAKES = 32 * KIB
MAX_MOUNTAINS = 64 * KIB
MAX_BASINS = 64 * KIB
MAX_DESERTS = 64 * KIB
MAX_RAINFORESTS = 32 * KIB
MAX_GRASSLANDS = 32 * KIB
MAX_PERMAFROST = 32 * KIB


def _shell_bytes() -> tuple[int, int, int]:
    scripts = [path.stat().st_size for path in (STATIC / "js").glob("*.js")]
    vendor = sum(
        (STATIC / "vendor" / name).stat().st_size
        for name in (
            "maplibre-gl.js",
            "maplibre-gl.css",
            "pannellum.js",
            "pannellum.css",
        )
    )
    css = (STATIC / "css" / "style.css").stat().st_size
    return sum(scripts), css, vendor


def test_static_assets_stay_within_budget() -> None:
    scripts = sorted(
        ((path.stat().st_size, path.name) for path in (STATIC / "js").glob("*.js")),
        reverse=True,
    )
    assert scripts
    biggest_size, biggest_name = scripts[0]
    assert biggest_size <= MAX_SINGLE_JS, (
        f"{biggest_name} 已 {biggest_size // KIB} KiB，超过单文件预算 {MAX_SINGLE_JS // KIB} KiB"
    )

    total_js, css, vendor = _shell_bytes()
    assert total_js <= MAX_TOTAL_JS, (
        f"自有 JS 共 {total_js // KIB} KiB，超过预算 {MAX_TOTAL_JS // KIB} KiB"
    )
    assert css <= MAX_CSS, f"style.css 已 {css // KIB} KiB，超过预算 {MAX_CSS // KIB} KiB"

    template = (ROOT / "woyou" / "templates" / "index.html").stat().st_size
    assert template <= MAX_TEMPLATE, (
        f"index.html 已 {template // KIB} KiB，超过预算 {MAX_TEMPLATE // KIB} KiB"
    )

    initial = total_js + css + vendor
    assert initial <= MAX_INITIAL_SHELL, (
        f"首屏壳资源共 {initial // KIB} KiB，超过预算 {MAX_INITIAL_SHELL // KIB} KiB"
    )

    rivers = (STATIC / "data" / "rivers.json").stat().st_size
    assert rivers <= MAX_RIVERS, (
        f"rivers.json 已 {rivers // KIB} KiB，超过懒加载预算 {MAX_RIVERS // KIB} KiB"
    )
    for name, limit in (
        ("volcanoes.json", MAX_VOLCANOES),
        ("lakes.json", MAX_LAKES),
        ("mountains.json", MAX_MOUNTAINS),
        ("basins.json", MAX_BASINS),
        ("deserts.json", MAX_DESERTS),
        ("rainforests.json", MAX_RAINFORESTS),
        ("grasslands.json", MAX_GRASSLANDS),
        ("permafrost.json", MAX_PERMAFROST),
    ):
        size = (STATIC / "data" / name).stat().st_size
        assert size <= limit, (
            f"{name} 已 {size // KIB} KiB，超过懒加载预算 {limit // KIB} KiB"
        )


def test_tile_metrics_window_and_percentiles() -> None:
    metrics = TileMetrics(window=8)
    for value in (1, 2, 3, 4, 100):
        metrics.record_hit(value, 10)
    metrics.record_miss()
    metrics.record_upstream(True, 200, 512)
    metrics.record_upstream(False, 300, 0)
    metrics.record_prefetch(True)
    metrics.record_prefetch(False)

    snapshot = metrics.snapshot()
    assert snapshot["hits"] == 5
    assert snapshot["misses"] == 1
    assert snapshot["hit_rate"] == round(5 / 6, 3)
    assert snapshot["hot_avg_ms"] == 22.0
    assert snapshot["hot_p95_ms"] == 100.0
    assert snapshot["upstream_ok"] == 1
    assert snapshot["upstream_errors"] == 1
    assert snapshot["prefetch_ok"] == 1
    assert snapshot["prefetch_errors"] == 1
    assert snapshot["bytes_served"] == 50
    assert snapshot["uptime_seconds"] >= 0


def test_project_urls_are_declared() -> None:
    project = tomllib.loads((ROOT / "pyproject.toml").read_text(encoding="utf-8"))["project"]
    urls = project.get("urls") or {}
    assert {"Homepage", "Repository", "Issues", "Changelog"} <= set(urls)
    for value in urls.values():
        assert value.startswith("https://"), value
