"""城市百科：求闻百科 + 百度百科事实，Wikidata 兜底。

维基百科整页 HTML 在部分网络下需要 2–6 秒；这里优先使用：
- 求闻百科 MediaWiki API：中文摘要与图片，约 0.2–1 秒；
- 百度百科公开接口：结构化事实（人口/面积/行政区），约 0.2 秒；
- Wikidata：前两者失败时的结构化兜底，约 2–4 秒。

所有来源都保留链接与署名。
"""

from __future__ import annotations

import asyncio
import html as html_lib
import math
import re
from typing import Any
from urllib.parse import quote

import httpx

QIUWEN_API = "https://www.qiuwenbaike.cn/api.php"
BAIDU_API = "https://baike.baidu.com/api/openapi/BaikeLemmaCardApi"
WIKIDATA_API = "https://www.wikidata.org/w/api.php"
COMMONS_API = "https://commons.wikimedia.org/w/api.php"
MAX_DISTANCE_KM = 150.0
_BAD_DESC = ("动画", "漫画", "游戏", "电影", "电视剧", "角色", "单词", "小说", "歌曲")

_TAG = re.compile(r"<[^>]+>")
_SUP = re.compile(r"<sup\b[^>]*>.*?</sup>", re.IGNORECASE | re.DOTALL)
_CITATION = re.compile(r"\[\s*(?:注\s*)?\d+\s*\]")
_SPACE = re.compile(r"\s+")


def _clean(value: Any) -> str:
    if value is None:
        return ""
    text = html_lib.unescape(str(value))
    text = _SUP.sub("", text)
    text = _TAG.sub("", text)
    text = _CITATION.sub("", text)
    text = text.replace("[编辑]", "").replace("[編輯]", "")
    return _SPACE.sub(" ", text).strip()


def _truncate(value: str, limit: int = 700) -> str:
    text = _clean(value)
    if len(text) <= limit:
        return text
    cut = text[:limit].rstrip()
    stop = cut.rfind("。")
    if stop >= limit * 0.55:
        cut = cut[: stop + 1]
    else:
        cut += "…"
    return cut


def _first_sentence(value: str, limit: int = 96) -> str:
    text = _clean(value)
    if not text:
        return ""
    stop = text.find("。")
    if 0 < stop < limit:
        return text[: stop + 1]
    return text[:limit] + ("…" if len(text) > limit else "")


def _baidu_facts(data: dict) -> list[dict[str, str]]:
    mapping = {
        "所属地区": "国家/地区",
        "面积": "面积",
        "人口": "人口",
        "常住人口": "人口",
        "行政区类别": "类型",
        "政府驻地": "政府驻地",
        "外文名": "外文名",
        "别名": "别名",
    }
    found: dict[str, str] = {}
    for item in data.get("card") or []:
        name = _clean(item.get("name"))
        label = mapping.get(name)
        if not label and "人口" in name:
            label = "人口"
        if not label or label in found:
            continue
        values = item.get("value") or item.get("format") or []
        if isinstance(values, str):
            values = [values]
        value = _clean("、".join(str(part) for part in values))
        if value:
            found[label] = value
    order = ["国家/地区", "类型", "人口", "面积", "海拔", "政府驻地", "外文名", "别名"]
    return [{"label": label, "value": found[label]} for label in order if label in found][:6]


def _baidu_image(value: str) -> str | None:
    base = value.split("?", 1)[0].strip()
    if not base:
        return None
    if base.startswith("//"):
        base = f"https:{base}"
    if base.startswith("http://"):
        base = f"https://{base[7:]}"
    return f"{base}?x-bce-process=image/resize,w_480"


async def _qiuwen(client: httpx.AsyncClient, name: str) -> dict[str, Any] | None:
    try:
        response = await client.get(
            QIUWEN_API,
            params={
                "action": "query",
                "prop": "extracts|pageimages",
                "titles": name,
                "format": "json",
                "exintro": 1,
                "explaintext": 1,
                "redirects": 1,
                "piprop": "thumbnail",
                "pithumbsize": 480,
            },
            timeout=5.0,
        )
        response.raise_for_status()
        pages = (response.json().get("query") or {}).get("pages") or {}
        page = next((item for item in pages.values() if item.get("extract")), None)
        if not page:
            return None
        extract = _clean(page.get("extract"))
        if not extract or "可以指" in extract[:80]:
            return None
        title = _clean(page.get("title")) or name
        url = f"https://www.qiuwenbaike.cn/wiki/{quote(title.replace(' ', '_'))}"
        image = (page.get("thumbnail") or {}).get("source")
        return {
            "found": True,
            "title": title,
            "description": _first_sentence(extract),
            "extract": _truncate(extract),
            "url": url,
            "link_label": "求闻百科",
            "image_url": image,
            "image_page": url,
            "facts": [],
            "source": "求闻百科",
        }
    except (httpx.HTTPError, ValueError, TypeError):
        return None


async def _baidu(client: httpx.AsyncClient, name: str) -> dict[str, Any] | None:
    try:
        response = await client.get(
            BAIDU_API,
            params={
                "scope": 103,
                "format": "json",
                "appid": 379020,
                "bk_key": name,
                "bk_length": 600,
            },
            timeout=4.0,
        )
        response.raise_for_status()
        data = response.json()
        title = _clean(data.get("title")) or name
        desc = _clean(data.get("desc"))
        abstract = _clean(data.get("abstract"))
        if "单词" in desc:
            return None
        if not abstract and not desc:
            return None
        url = _clean(data.get("url"))
        if url.startswith("http://"):
            url = f"https://{url[7:]}"
        if not url:
            url = f"https://baike.baidu.com/item/{quote(title)}"
        image = _baidu_image(_clean(data.get("image")))
        return {
            "found": True,
            "title": title,
            "description": desc,
            "extract": _truncate(abstract or desc),
            "url": url,
            "link_label": "百度百科",
            "image_url": image,
            "image_page": url,
            "facts": _baidu_facts(data),
            "source": "百度百科",
        }
    except (httpx.HTTPError, ValueError, TypeError):
        return None


def _claim(entity: dict, prop: str) -> dict | None:
    claims = (entity.get("claims") or {}).get(prop) or []
    if not claims:
        return None
    preferred = [claim for claim in claims if claim.get("rank") == "preferred"]
    return (preferred or claims)[0]


def _quantity(entity: dict, prop: str) -> tuple[float, str] | None:
    claim = _claim(entity, prop)
    if not claim:
        return None
    value = (claim.get("mainsnak") or {}).get("datavalue", {}).get("value") or {}
    try:
        amount = float(str(value.get("amount", "")).replace("+", ""))
    except (TypeError, ValueError):
        return None
    return amount, str(value.get("unit") or "")


def _item_id(entity: dict, prop: str) -> str | None:
    claim = _claim(entity, prop)
    if not claim:
        return None
    value = (claim.get("mainsnak") or {}).get("datavalue", {}).get("value") or {}
    return value.get("id")


def _string(entity: dict, prop: str) -> str | None:
    claim = _claim(entity, prop)
    if not claim:
        return None
    value = (claim.get("mainsnak") or {}).get("datavalue", {}).get("value")
    return str(value) if value else None


def _coordinates(entity: dict) -> tuple[float, float] | None:
    claim = _claim(entity, "P625")
    if not claim:
        return None
    value = (claim.get("mainsnak") or {}).get("datavalue", {}).get("value") or {}
    try:
        return float(value["latitude"]), float(value["longitude"])
    except (KeyError, TypeError, ValueError):
        return None


def _distance_km(lat1: float, lon1: float, lat2: float, lon2: float) -> float:
    lat1, lon1, lat2, lon2 = map(math.radians, (lat1, lon1, lat2, lon2))
    dlat = lat2 - lat1
    dlon = lon2 - lon1
    a = math.sin(dlat / 2) ** 2 + math.cos(lat1) * math.cos(lat2) * math.sin(dlon / 2) ** 2
    return 6371.0 * 2 * math.asin(math.sqrt(a))


async def _search(client: httpx.AsyncClient, name: str) -> list[str]:
    params = {
        "action": "wbsearchentities",
        "search": name,
        "language": "zh",
        "uselang": "zh",
        "type": "item",
        "limit": 6,
        "format": "json",
    }
    response = await client.get(WIKIDATA_API, params=params, timeout=6.0)
    if response.status_code == 429:
        await asyncio.sleep(1.5)
        response = await client.get(WIKIDATA_API, params=params, timeout=6.0)
    response.raise_for_status()
    return [
        item["id"]
        for item in response.json().get("search", [])
        if item.get("id", "").startswith("Q")
    ]


async def _entities(client: httpx.AsyncClient, ids: list[str]) -> dict[str, dict]:
    if not ids:
        return {}
    params = {
        "action": "wbgetentities",
        "ids": "|".join(ids),
        "props": "labels|descriptions|claims|sitelinks",
        "languages": "zh|en",
        "sitefilter": "zhwiki|enwiki",
        "format": "json",
    }
    response = await client.get(WIKIDATA_API, params=params, timeout=6.0)
    if response.status_code == 429:
        await asyncio.sleep(1.5)
        response = await client.get(WIKIDATA_API, params=params, timeout=6.0)
    response.raise_for_status()
    return response.json().get("entities") or {}


async def _image_url(client: httpx.AsyncClient, filename: str) -> tuple[str | None, str | None]:
    try:
        response = await client.get(
            COMMONS_API,
            params={
                "action": "query",
                "format": "json",
                "prop": "imageinfo",
                "iiprop": "url",
                "iiurlwidth": 480,
                "titles": f"File:{filename}",
            },
            timeout=3.0,
        )
        response.raise_for_status()
        pages = (response.json().get("query") or {}).get("pages") or {}
        page = next(iter(pages.values()), {})
        info = (page.get("imageinfo") or [{}])[0]
        thumb = info.get("thumburl") or info.get("url")
        page_url = f"https://commons.wikimedia.org/wiki/File:{quote(filename.replace(' ', '_'))}"
        return thumb, page_url
    except (httpx.HTTPError, ValueError):
        return None, None


def _label(entity: dict, lang: str = "zh") -> str | None:
    labels = entity.get("labels") or {}
    return (labels.get(lang) or labels.get("en") or {}).get("value")


def _description(entity: dict) -> str | None:
    descriptions = entity.get("descriptions") or {}
    return (descriptions.get("zh") or descriptions.get("en") or {}).get("value")


async def _wikidata(
    client: httpx.AsyncClient,
    name: str,
    lat: float,
    lon: float,
    country_hint: str | None = None,
) -> dict[str, Any] | None:
    ids = await _search(client, name)
    if not ids:
        return None
    entities = await _entities(client, ids)

    best: tuple[float, str, dict] | None = None
    for qid in ids:
        entity = entities.get(qid) or {}
        coords = _coordinates(entity)
        if not coords:
            continue
        distance = _distance_km(lat, lon, coords[0], coords[1])
        if distance > MAX_DISTANCE_KM:
            continue
        label = _label(entity) or ""
        label_en = (_label(entity, "en") or "").strip()
        score = distance
        if name in (label, label_en):
            score -= 1_000_000
        elif name.replace("市", "") in (label.replace("市", ""), label_en.replace("市", "")):
            score -= 500_000
        elif name in label or label in name or name in label_en:
            score -= 100_000
        if _claim(entity, "P1082"):
            score -= 50_000
        if _claim(entity, "P2046"):
            score -= 10_000
        if not _claim(entity, "P1082") and not _claim(entity, "P2046"):
            score += 2_000_000
        if best is None or score < best[0]:
            best = (score, qid, entity)
    if best is None:
        return None

    _, qid, entity = best
    coords = _coordinates(entity) or (lat, lon)
    distance = _distance_km(lat, lon, coords[0], coords[1])
    title = _label(entity) or name
    description = _description(entity) or ""
    country = (country_hint or "").strip() or None
    country_id = _item_id(entity, "P17") if not country else None
    if country_id:
        countries = await _entities(client, [country_id])
        country = _label(countries.get(country_id) or {})

    population = _quantity(entity, "P1082")
    area = _quantity(entity, "P2046")
    elevation = _quantity(entity, "P2044")
    facts: list[dict[str, str]] = []
    if country:
        facts.append({"label": "国家/地区", "value": country})
    if population:
        facts.append({"label": "人口", "value": f"{int(population[0]):,}"})
    if area and area[1].endswith("Q712226"):
        facts.append({"label": "面积", "value": f"{area[0]:,.0f} km²"})
    if elevation and elevation[1].endswith("Q11573"):
        facts.append({"label": "海拔", "value": f"{elevation[0]:,.0f} m"})

    image_name = _string(entity, "P18")
    image_url, image_page = (None, None)
    if image_name:
        image_url, image_page = await _image_url(client, image_name)

    links = entity.get("sitelinks") or {}
    wiki_title = (links.get("zhwiki") or {}).get("title")
    wiki_lang = "zh"
    if not wiki_title:
        wiki_title = (links.get("enwiki") or {}).get("title")
        wiki_lang = "en"
    if wiki_title:
        url = f"https://{wiki_lang}.wikipedia.org/wiki/{quote(wiki_title.replace(' ', '_'))}"
        link_label = "维基百科"
    else:
        url = f"https://www.wikidata.org/wiki/{qid}"
        link_label = "Wikidata"

    return {
        "found": True,
        "id": qid,
        "title": title,
        "description": description,
        "extract": description,
        "url": url,
        "link_label": link_label,
        "image_url": image_url,
        "image_page": image_page,
        "facts": facts,
        "distance_km": round(distance, 1),
        "source": "Wikidata",
    }


async def lookup(
    client: httpx.AsyncClient,
    name: str,
    lat: float,
    lon: float,
    country_hint: str | None = None,
) -> dict[str, Any] | None:
    """优先求闻/百度，失败后回退 Wikidata；不拉取维基百科整页 HTML。"""
    name = _SPACE.sub(" ", name).strip()
    if not name:
        return None

    q_task = asyncio.create_task(_qiuwen(client, name))
    b_task = asyncio.create_task(_baidu(client, name))
    qiuwen = None
    baidu = None

    try:
        qiuwen = await q_task
    except (httpx.HTTPError, ValueError, TypeError):
        qiuwen = None

    if qiuwen:
        try:
            baidu = await asyncio.wait_for(b_task, timeout=2.0)
        except (TimeoutError, asyncio.CancelledError, httpx.HTTPError, ValueError):
            baidu = None
        if baidu and any(
            word in (baidu.get("description") or "") for word in _BAD_DESC
        ):
            baidu = None
        if baidu:
            qiuwen["facts"] = baidu.get("facts") or qiuwen.get("facts") or []
            qiuwen["image_url"] = qiuwen.get("image_url") or baidu.get("image_url")
            qiuwen["image_page"] = qiuwen.get("image_page") or baidu.get("image_page")
            qiuwen["image_fallback"] = (
                baidu.get("image_url") if qiuwen.get("image_url") else None
            )
            qiuwen["image_fallback_page"] = baidu.get("image_page")
            if qiuwen.get("facts"):
                qiuwen["source"] = "求闻百科 · 百度百科"
        return qiuwen

    try:
        baidu = await asyncio.wait_for(b_task, timeout=4.0)
    except (TimeoutError, asyncio.CancelledError, httpx.HTTPError, ValueError):
        baidu = None
    if baidu:
        return baidu
    return await _wikidata(client, name, lat, lon, country_hint)
