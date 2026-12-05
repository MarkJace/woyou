"""PWA 资产清单：Service Worker 缓存的文件必须存在，且不能漏掉前端模块。"""

from __future__ import annotations

import re
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
STATIC = ROOT / "woyou" / "static"


def test_service_worker_assets_exist() -> None:
    text = (STATIC / "sw.js").read_text(encoding="utf-8")
    block = text.split("const ASSETS = [", 1)[1].split("];", 1)[0]
    assets = re.findall(r'"([^"]+)"', block)
    assert assets

    for asset in assets:
        if asset == "/":
            continue
        relative = asset.removeprefix("/static/").lstrip("/")
        assert (STATIC / relative).is_file(), asset

    modules = {f"/static/js/{path.name}" for path in (STATIC / "js").glob("*.js")}
    assert modules <= set(assets), "新增前端模块后要同步进 Service Worker"
