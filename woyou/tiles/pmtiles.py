"""PMTiles v3 读取器（最小实现）。

只实现单文件离线底图需要的部分：头部、目录和按 z/x/y 取瓦片。
算法来自 Protomaps 的 pmtiles 项目（BSD-3-Clause），为减少运行时依赖而内置。
"""

from __future__ import annotations

import gzip
import io
import json
import threading
from enum import Enum
from pathlib import Path
from typing import Any


class Compression(Enum):
    UNKNOWN = 0
    NONE = 1
    GZIP = 2
    BROTLI = 3
    ZSTD = 4


class TileType(Enum):
    UNKNOWN = 0
    MVT = 1
    PNG = 2
    JPEG = 3
    WEBP = 4
    AVIF = 5
    MLT = 6


_CONTENT_TYPES = {
    TileType.MVT: "application/vnd.mapbox-vector-tile",
    TileType.PNG: "image/png",
    TileType.JPEG: "image/jpeg",
    TileType.WEBP: "image/webp",
    TileType.AVIF: "image/avif",
}


class PmtilesError(Exception):
    pass


class Entry:
    __slots__ = ("length", "offset", "run_length", "tile_id")

    def __init__(self, tile_id: int, offset: int = 0, length: int = 0, run_length: int = 0):
        self.tile_id = tile_id
        self.offset = offset
        self.length = length
        self.run_length = run_length


def _read_varint(stream: io.BytesIO) -> int:
    shift = 0
    result = 0
    while True:
        raw = stream.read(1)
        if not raw:
            raise PmtilesError("目录数据不完整")
        value = raw[0]
        result |= (value & 0x7F) << shift
        shift += 7
        if not value & 0x80:
            return result


def _deserialize_directory(buf: bytes, compression: Compression) -> list[Entry]:
    if compression == Compression.GZIP:
        buf = gzip.decompress(buf)
    stream = io.BytesIO(buf)
    count = _read_varint(stream)
    entries: list[Entry] = []
    last_id = 0
    for _ in range(count):
        last_id += _read_varint(stream)
        entries.append(Entry(last_id))
    for entry in entries:
        entry.run_length = _read_varint(stream)
    for entry in entries:
        entry.length = _read_varint(stream)
    for index, entry in enumerate(entries):
        raw = _read_varint(stream)
        if index > 0 and raw == 0:
            previous = entries[index - 1]
            entry.offset = previous.offset + previous.length
        else:
            entry.offset = raw - 1
    return entries


def _deserialize_header(buf: bytes) -> dict[str, Any]:
    if len(buf) < 127 or buf[:7] != b"PMTiles":
        raise PmtilesError("不是 PMTiles 文件")
    if buf[7] != 3:
        raise PmtilesError("只支持 PMTiles v3")
    return {
        "version": buf[7],
        "root_offset": int.from_bytes(buf[8:16], "little"),
        "root_length": int.from_bytes(buf[16:24], "little"),
        "metadata_offset": int.from_bytes(buf[24:32], "little"),
        "metadata_length": int.from_bytes(buf[32:40], "little"),
        "leaf_directory_offset": int.from_bytes(buf[40:48], "little"),
        "leaf_directory_length": int.from_bytes(buf[48:56], "little"),
        "tile_data_offset": int.from_bytes(buf[56:64], "little"),
        "tile_data_length": int.from_bytes(buf[64:72], "little"),
        "addressed_tiles_count": int.from_bytes(buf[72:80], "little"),
        "tile_entries_count": int.from_bytes(buf[80:88], "little"),
        "tile_contents_count": int.from_bytes(buf[88:96], "little"),
        "clustered": buf[96] == 0x1,
        "internal_compression": Compression(buf[97]),
        "tile_compression": Compression(buf[98]),
        "tile_type": TileType(buf[99]),
        "min_zoom": buf[100],
        "max_zoom": buf[101],
        "center_zoom": buf[118],
    }


def _rotate(size: int, x: int, y: int, rx: int, ry: int) -> tuple[int, int]:
    if ry == 0:
        if rx != 0:
            x = size - 1 - x
            y = size - 1 - y
        x, y = y, x
    return x, y


def zxy_to_tileid(z: int, x: int, y: int) -> int:
    if z > 31:
        raise PmtilesError("zoom 超出 PMTiles 限制")
    if x >= 1 << z or y >= 1 << z:
        raise PmtilesError("瓦片坐标越界")
    acc = ((1 << (z * 2)) - 1) // 3
    for a in range(z - 1, -1, -1):
        size = 1 << a
        rx = size & x
        ry = size & y
        acc += ((3 * rx) ^ ry) << a
        x, y = _rotate(size, x, y, rx, ry)
    return acc


def _find_tile(entries: list[Entry], tile_id: int) -> Entry | None:
    low, high = 0, len(entries) - 1
    while low <= high:
        middle = (high + low) >> 1
        delta = tile_id - entries[middle].tile_id
        if delta > 0:
            low = middle + 1
        elif delta < 0:
            high = middle - 1
        else:
            return entries[middle]
    if high >= 0:
        entry = entries[high]
        if entry.run_length == 0 or tile_id - entry.tile_id < entry.run_length:
            return entry
    return None


class PmtilesArchive:
    """一个本地 .pmtiles 文件的读取句柄。"""

    def __init__(self, path: Path):
        self.path = Path(path)
        self._file = open(self.path, "rb")  # noqa: SIM115 - 句柄随 archive 生命周期关闭
        self._mtime = self.path.stat().st_mtime
        self.header = _deserialize_header(self._read(0, 127))

    def close(self) -> None:
        self._file.close()

    def _read(self, offset: int, length: int) -> bytes:
        self._file.seek(offset)
        return self._file.read(length)

    @property
    def content_type(self) -> str:
        return _CONTENT_TYPES.get(self.header["tile_type"], "application/octet-stream")

    def metadata(self) -> dict[str, Any]:
        header = self.header
        if not header["metadata_length"]:
            return {}
        raw = self._read(header["metadata_offset"], header["metadata_length"])
        if header["internal_compression"] == Compression.GZIP:
            raw = gzip.decompress(raw)
        try:
            return json.loads(raw)
        except (TypeError, ValueError):
            return {}

    def get(self, z: int, x: int, y: int) -> bytes | None:
        if z < self.header["min_zoom"] or z > self.header["max_zoom"]:
            return None
        try:
            tile_id = zxy_to_tileid(z, x, y)
        except PmtilesError:
            return None
        offset = self.header["root_offset"]
        length = self.header["root_length"]
        for _ in range(4):
            entries = _deserialize_directory(
                self._read(offset, length), self.header["internal_compression"]
            )
            entry = _find_tile(entries, tile_id)
            if entry is None:
                return None
            if entry.run_length == 0:
                offset = self.header["leaf_directory_offset"] + entry.offset
                length = entry.length
                continue
            if entry.length == 0:
                return None
            data = self._read(self.header["tile_data_offset"] + entry.offset, entry.length)
            if self.header["tile_compression"] == Compression.GZIP:
                data = gzip.decompress(data)
            return data
        return None


_ARCHIVES: dict[str, PmtilesArchive] = {}
_LOCK = threading.Lock()


def get_archive(path: Path) -> PmtilesArchive:
    key = str(Path(path).resolve())
    mtime = Path(path).stat().st_mtime
    with _LOCK:
        archive = _ARCHIVES.get(key)
        if archive is None or archive._mtime != mtime:
            if archive is not None:
                archive.close()
            archive = PmtilesArchive(Path(path))
            _ARCHIVES[key] = archive
        return archive


def close_archives() -> None:
    with _LOCK:
        for archive in _ARCHIVES.values():
            archive.close()
        _ARCHIVES.clear()
