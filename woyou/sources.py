"""数据源定义、加载与 URL 拼装。"""

from __future__ import annotations

import logging
import os
from dataclasses import dataclass, field, fields
from datetime import UTC, datetime, timedelta
from pathlib import Path
from typing import Any
from urllib.parse import urlencode

import yaml

from .config import PACKAGE_DIR, PROJECT_ROOT

log = logging.getLogger(__name__)


@dataclass
class Source:
    id: str
    name: str
    url: str = ""
    type: str = "raster"  # raster | raster-dem | vector | pmtiles
    protocol: str = "xyz"  # xyz | tms | wmts
    category: str = "base"  # base | weather | terrain | overlay
    min_zoom: int = 0
    max_zoom: int = 19
    tile_size: int = 256
    attribution: str = ""
    cache: bool = True
    enabled: bool = True
    opacity: float = 0.6
    date_offset: int | None = None
    headers: dict[str, str] = field(default_factory=dict)
    icon: str = ""
    description: str = ""
    group: str = ""  # annual 表示年度时间轴图层，不出现在普通底图列表
    encoding: str = ""  # raster-dem: terrarium | mapbox
    format: str = ""  # pmtiles / vector: png | jpg | webp | pbf
    exportable: bool = True  # 是否允许离线导出（受数据源条款约束）
    path: str = ""  # pmtiles: 相对 data_dir 或绝对路径
    subdomains: list[str] = field(default_factory=lambda: ["a", "b", "c"])
    wmts: dict[str, Any] = field(default_factory=dict)
    layers: list[dict[str, Any]] = field(default_factory=list)  # vector 样式层

    def _date(self) -> str:
        offset = self.date_offset or 0
        return (datetime.now(UTC) + timedelta(days=offset)).strftime("%Y-%m-%d")

    def _subdomain(self, x: int, y: int) -> str:
        if not self.subdomains:
            return ""
        return self.subdomains[(x + y) % len(self.subdomains)]

    def tile_url(self, z: int, x: int, y: int) -> str:
        if self.protocol == "wmts":
            return self._wmts_url(z, x, y)
        tile_y = (1 << z) - 1 - y if self.protocol == "tms" else y
        return self.url.format(
            z=z,
            x=x,
            y=tile_y,
            date=self._date(),
            s=self._subdomain(x, y),
        )

    def _wmts_url(self, z: int, x: int, y: int) -> str:
        config = self.wmts or {}
        params: dict[str, Any] = {
            "SERVICE": "WMTS",
            "REQUEST": "GetTile",
            "VERSION": "1.0.0",
            "LAYER": config.get("layer", ""),
            "STYLE": config.get("style", "default"),
            "TILEMATRIXSET": config.get("tilematrixset", ""),
            "TILEMATRIX": str(config.get("tilematrix", "{z}")).format(z=z),
            "TILEROW": str(config.get("tilerow", "{y}")).format(y=y),
            "TILECOL": str(config.get("tilecol", "{x}")).format(x=x),
            "FORMAT": config.get("format", "image/png"),
        }
        params.update(config.get("params") or {})
        base = self.url.format(s=self._subdomain(x, y))
        separator = "&" if "?" in base else "?"
        return f"{base}{separator}{urlencode(params)}"

    def cache_key(self) -> str:
        if self.date_offset is not None:
            return f"{self.id}@{self._date()}"
        return self.id

    def public(self) -> dict[str, Any]:
        return {
            "id": self.id,
            "name": self.name,
            "type": self.type,
            "category": self.category,
            "max_zoom": self.max_zoom,
            "attribution": self.attribution,
            "enabled": self.enabled,
            "opacity": self.opacity,
            "icon": self.icon,
            "description": self.description,
            "group": self.group,
            "encoding": self.encoding,
            "format": self.format,
            "subdomains": self.subdomains,
            "layers": self.layers,
            "exportable": self.exportable,
        }


DEFAULT_SOURCES: list[dict[str, Any]] = [
    {
        "id": "osm",
        "name": "街道地图",
        "url": "https://tile.openstreetmap.de/{z}/{x}/{y}.png",
        "category": "base",
        "max_zoom": 19,
        "attribution": "© OpenStreetMap contributors",
        "icon": "streets",
        "description": "开放街道底图，适合看道路、地名与城市结构",
        "exportable": False,
    },
    {
        "id": "esri-street",
        "name": "街道地图 · Esri",
        "url": (
            "https://server.arcgisonline.com/ArcGIS/rest/services/"
            "World_Street_Map/MapServer/tile/{z}/{y}/{x}"
        ),
        "category": "base",
        "max_zoom": 19,
        "attribution": "Esri, HERE, Garmin, © OpenStreetMap contributors",
        "icon": "streets",
        "description": "带完整道路与地名标注的全球街道图",
        "exportable": False,
    },
    {
        "id": "esri-light",
        "name": "浅色街道图",
        "url": (
            "https://server.arcgisonline.com/ArcGIS/rest/services/"
            "Canvas/World_Light_Gray_Base/MapServer/tile/{z}/{y}/{x}"
        ),
        "category": "base",
        "max_zoom": 16,
        "attribution": "Esri, HERE, Garmin, © OpenStreetMap contributors",
        "icon": "streets",
        "description": "无标注的浅色街道底图，配合地图标识显示地名",
        "exportable": False,
    },
    {
        "id": "osm-hot",
        "name": "街道地图 · OSM HOT",
        "url": "https://a.tile.openstreetmap.fr/hot/{z}/{x}/{y}.png",
        "category": "base",
        "max_zoom": 19,
        "attribution": "© OpenStreetMap contributors, HOT",
        "icon": "streets",
        "description": "人道主义风格的 OSM 街道图，道路更醒目",
        "exportable": False,
    },
    {
        "id": "esri-imagery",
        "name": "卫星影像",
        "url": (
            "https://server.arcgisonline.com/ArcGIS/rest/services/"
            "World_Imagery/MapServer/tile/{z}/{y}/{x}"
        ),
        "category": "base",
        "max_zoom": 19,
        "attribution": "Esri, Maxar, Earthstar Geographics",
        "icon": "satellite",
        "description": "高分辨率卫星影像，城市区域可达亚米级",
        "exportable": False,
    },
    {
        "id": "esri-topo",
        "name": "地形图",
        "url": (
            "https://server.arcgisonline.com/ArcGIS/rest/services/"
            "World_Topo_Map/MapServer/tile/{z}/{y}/{x}"
        ),
        "category": "base",
        "max_zoom": 19,
        "attribution": "Esri, HERE, Garmin, USGS",
        "icon": "terrain",
        "description": "带等高线与地名标注的地形底图",
        "exportable": False,
    },
    {
        "id": "terrain-dem",
        "name": "地形高程",
        "url": "https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{z}/{x}/{y}.png",
        "category": "terrain",
        "type": "raster-dem",
        "encoding": "terrarium",
        "max_zoom": 15,
        "attribution": "Mapzen Terrain Tiles · AWS Open Data",
        "icon": "terrain",
        "description": "Terrarium 编码高程，用于 3D 地形与山体阴影",
    },
    {
        "id": "gibs-elevation",
        "name": "海拔高度",
        "url": (
            "https://gibs.earthdata.nasa.gov/wmts/epsg3857/best/"
            "ASTER_GDEM_Color_Shaded_Relief/default/"
            "GoogleMapsCompatible_Level12/{z}/{y}/{x}.jpg"
        ),
        "category": "overlay",
        "max_zoom": 12,
        "opacity": 0.65,
        "attribution": "NASA GIBS / ASTER GDEM",
        "icon": "terrain",
        "description": "全球彩色高程与山体阴影，按颜色查看海拔分布",
        "exportable": False,
    },
    {
        "id": "gibs-clouds",
        "name": "卫星云图",
        "url": (
            "https://gibs.earthdata.nasa.gov/wmts/epsg3857/best/"
            "MODIS_Terra_CorrectedReflectance_TrueColor/default/{date}/"
            "GoogleMapsCompatible_Level9/{z}/{y}/{x}.jpg"
        ),
        "category": "weather",
        "max_zoom": 9,
        "date_offset": -1,
        "opacity": 0.55,
        "attribution": "NASA GIBS / MODIS Terra",
        "icon": "clouds",
        "description": "NASA 每日真彩云图，可看云系、台风与沙尘",
    },
]


# 年度无云影像：同一套 WMTS 图层按年份生成，供时间轴切换。
# EOX 从 2017 年开始提供 s2cloudless 年度图层（2016 返回 404）。
for _year in range(2017, 2025):
    DEFAULT_SOURCES.append(
        {
            "id": f"eox-s2cloudless-{_year}",
            "name": f"无云影像 {_year}",
            "url": (
                "https://tiles.maps.eox.at/wmts/1.0.0/"
                f"s2cloudless-{_year}_3857/default/g/{{z}}/{{y}}/{{x}}.jpg"
            ),
            "category": "base",
            "group": "annual",
            "max_zoom": 14,
            "attribution": "Sentinel-2 cloudless by EOX (modified Copernicus data)",
            "icon": "cloudless",
            "description": "Sentinel-2 年度无云合成，适合看地表与大尺度变化",
        }
    )


# 关闭地图标识时，街道栅格切换到无标注的 Esri 浅色底图；地形图切到 Terrain Base。
DEFAULT_SOURCES.extend([
    {"id": "esri-terrain-clean", "name": "无标识地形图", "category": "reference",
     "url": "https://server.arcgisonline.com/ArcGIS/rest/services/World_Terrain_Base/MapServer/tile/{z}/{y}/{x}",
     "exportable": False, "max_zoom": 13, "attribution": "Esri, USGS, NOAA"},
])


def _candidate_paths() -> list[Path]:
    paths: list[Path] = []
    env = os.getenv("WOYOU_SOURCES")
    if env:
        paths.append(Path(env).expanduser())
    paths.extend(
        [
            Path.cwd() / "sources.yaml",
            PROJECT_ROOT / "sources.yaml",
            PACKAGE_DIR / "sources.yaml",
        ]
    )
    return paths


def load_sources(path: str | Path | None = None) -> dict[str, Source]:
    """加载数据源；YAML 中的同 id 项覆盖内置默认值。"""
    merged: dict[str, dict[str, Any]] = {item["id"]: dict(item) for item in DEFAULT_SOURCES}

    source_path: Path | None = Path(path).expanduser() if path else None
    if source_path is None:
        for candidate in _candidate_paths():
            if candidate.is_file():
                source_path = candidate
                break

    if source_path is not None and source_path.is_file():
        try:
            raw = yaml.safe_load(source_path.read_text(encoding="utf-8")) or []
        except Exception as exc:  # noqa: BLE001
            log.warning("读取 %s 失败：%s", source_path, exc)
        else:
            if isinstance(raw, list):
                for item in raw:
                    if not isinstance(item, dict) or not item.get("id"):
                        continue
                    merged[item["id"]] = {**merged.get(item["id"], {}), **item}
            else:
                log.warning("%s 应为列表，已忽略", source_path)

    allowed = {f.name for f in fields(Source)}
    result: dict[str, Source] = {}
    for source_id, item in merged.items():
        clean = {k: v for k, v in item.items() if k in allowed}
        try:
            result[source_id] = Source(**clean)
        except Exception as exc:  # noqa: BLE001
            log.warning("数据源 %s 配置无效：%s", source_id, exc)
    return result
