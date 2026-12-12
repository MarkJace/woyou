"""版本号、依赖清单与打包元数据的一致性检查。"""

from __future__ import annotations

import json
import re
import tomllib
from pathlib import Path

import woyou

ROOT = Path(__file__).resolve().parent.parent


def _names(lines: list[str]) -> set[str]:
    names: set[str] = set()
    for line in lines:
        line = line.strip()
        if not line or line.startswith(("#", "-")):
            continue
        match = re.match(r"([A-Za-z0-9_.-]+)", line)
        if match:
            names.add(match.group(1).lower().replace("_", "-"))
    return names


def _project() -> dict:
    return tomllib.loads((ROOT / "pyproject.toml").read_text(encoding="utf-8"))["project"]


def test_version_has_single_source_and_is_documented() -> None:
    project = _project()
    assert "version" not in project, "版本号应只来自 woyou.__version__"
    assert f"v{woyou.__version__}" in (ROOT / "README.md").read_text(encoding="utf-8")
    assert f"[{woyou.__version__}]" in (ROOT / "CHANGELOG.md").read_text(encoding="utf-8")
    # plan.md 是本地开发文档，已从仓库取消追踪；存在时仍校验版本同步。
    plan = ROOT / "plan.md"
    if plan.exists():
        assert f"v{woyou.__version__}" in plan.read_text(encoding="utf-8")
    package = json.loads((ROOT / "package.json").read_text(encoding="utf-8"))
    assert package["version"] == woyou.__version__


def test_runtime_requirements_cover_pyproject() -> None:
    project = _project()
    declared = _names([item for item in project["dependencies"]])
    pinned = _names((ROOT / "requirements.txt").read_text(encoding="utf-8").splitlines())
    assert declared <= pinned, declared - pinned


def test_dev_requirements_cover_dev_extra() -> None:
    dev = _names(_project()["optional-dependencies"]["dev"])
    pinned = _names((ROOT / "requirements-dev.txt").read_text(encoding="utf-8").splitlines())
    assert dev <= pinned, dev - pinned
