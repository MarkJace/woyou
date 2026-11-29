"""本地缓存管理 API：统计、单源清理、总预算、打开数据目录。"""

from __future__ import annotations

import os
import shutil
import subprocess
import sys
from pathlib import Path

from fastapi import APIRouter, HTTPException, Request
from pydantic import BaseModel, Field

from ..db import Database
from ..tiles.cache import CacheManager

router = APIRouter(prefix="/api/v1", tags=["cache"])


class BudgetIn(BaseModel):
    mb: int = Field(..., ge=64, le=102400)


def _manager(request: Request) -> CacheManager:
    return request.app.state.caches


def _open_directory(path: Path) -> bool:
    if sys.platform == "darwin":
        command = ["open", str(path)]
    elif os.name == "nt":
        try:
            os.startfile(str(path))  # type: ignore[attr-defined]
            return True
        except OSError:
            return False
    else:
        command = ["xdg-open", str(path)]
    if not shutil.which(command[0]):
        return False
    try:
        subprocess.Popen(
            command,
            stdout=subprocess.DEVNULL,
            stderr=subprocess.DEVNULL,
            start_new_session=True,
        )
    except OSError:
        return False
    return True


@router.get("/cache")
async def cache_stats(request: Request) -> dict:
    data = _manager(request).stats()
    data["budget_mb"] = round(data["budget_bytes"] / (1024 * 1024))
    data["budget_max_mb"] = 102400
    return data


@router.put("/cache/budget")
async def set_budget(request: Request, body: BudgetIn) -> dict:
    manager = _manager(request)
    freed = manager.set_budget(body.mb * 1024 * 1024)
    db: Database = request.app.state.db
    db.set_setting("cache_max_mb", body.mb)
    request.app.state.cache_budget_mb = body.mb
    return {
        "budget_mb": body.mb,
        "freed_bytes": freed,
        "total_disk_bytes": manager.total_disk_bytes(),
    }


@router.delete("/cache/{key}")
async def clear_cache(request: Request, key: str) -> dict:
    freed = _manager(request).clear(key)
    if not freed:
        raise HTTPException(status_code=404, detail="缓存不存在")
    return {"cleared": key, "freed_bytes": freed}


@router.delete("/cache")
async def clear_all_cache(request: Request) -> dict:
    freed = _manager(request).clear_all()
    return {"freed_bytes": freed}


@router.post("/cache/open")
async def open_cache_dir(request: Request) -> dict:
    path: Path = request.app.state.settings.data_dir
    if not _open_directory(path):
        raise HTTPException(status_code=501, detail="当前系统无法自动打开文件管理器")
    return {"ok": True, "path": str(path)}
