"""sources.yaml 合并优先级与插件字段。"""

from __future__ import annotations

from woyou.sources import load_sources


def test_yaml_overrides_defaults_and_appends(tmp_path) -> None:
    path = tmp_path / "sources.yaml"
    path.write_text(
        """
- id: osm
  name: 我的 OSM
  max_zoom: 17
- id: custom
  name: 自定义源
  url: "https://example.com/{z}/{x}/{y}.png"
  protocol: tms
  category: base
  max_zoom: 12
  exportable: false
""",
        encoding="utf-8",
    )

    sources = load_sources(path)

    assert sources["osm"].name == "我的 OSM"
    assert sources["osm"].max_zoom == 17
    assert sources["custom"].protocol == "tms"
    assert sources["custom"].exportable is False
    assert sources["custom"].tile_url(2, 1, 0).endswith("/2/1/3.png")


def test_yaml_last_entry_wins(tmp_path) -> None:
    path = tmp_path / "sources.yaml"
    path.write_text(
        """
- id: osm
  name: 第一次
- id: osm
  name: 第二次
""",
        encoding="utf-8",
    )
    sources = load_sources(path)
    assert sources["osm"].name == "第二次"


def test_invalid_yaml_structure_is_ignored(tmp_path) -> None:
    path = tmp_path / "sources.yaml"
    path.write_text("id: not-a-list\n", encoding="utf-8")
    sources = load_sources(path)
    assert "osm" in sources


def test_public_hides_local_path(tmp_path) -> None:
    path = tmp_path / "sources.yaml"
    path.write_text(
        """
- id: offline
  name: 离线包
  type: pmtiles
  path: offline/city.pmtiles
  category: base
""",
        encoding="utf-8",
    )
    source = load_sources(path)["offline"]
    public = source.public()
    assert public["id"] == "offline"
    assert public["type"] == "pmtiles"
    assert "path" not in public
    assert public["exportable"] is True
