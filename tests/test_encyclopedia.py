import asyncio

import httpx

from woyou.providers import encyclopedia


def _entity(label: str, lat: float, lon: float, **claims) -> dict:
    data = {
        "labels": {"zh": {"value": label}},
        "descriptions": {"zh": {"value": f"{label}的简介"}},
        "claims": {
            "P625": [
                {
                    "mainsnak": {
                        "datavalue": {
                            "value": {"latitude": lat, "longitude": lon}
                        }
                    }
                }
            ]
        },
        "sitelinks": {"zhwiki": {"title": label}},
    }
    data["claims"].update(claims)
    return data


def _claim(value: str, unit: str = "1") -> list[dict]:
    return [
        {
            "mainsnak": {
                "datavalue": {"value": {"amount": value, "unit": unit}}
            }
        }
    ]


QIUWEN = {
    "query": {
        "pages": {
            "1": {
                "pageid": 1,
                "title": "杭州市",
                "extract": "杭州市是浙江省的省会城市，位于中国东部沿海，是著名的历史文化名城。",
                "thumbnail": {"source": "https://tu.example/hangzhou.png"},
            }
        }
    }
}

BAIDU = {
    "title": "杭州市",
    "desc": "浙江省辖地级市、省会",
    "abstract": "杭州市是浙江省省会，位于中国东部沿海。",
    "url": "http://baike.baidu.com/item/杭州市",
    "image": "https://bkimg.example/pic/hz?x-bce-process=image/format,f_auto",
    "card": [
        {"name": "所属地区", "value": ["中国浙江省"]},
        {"name": "面积", "value": ["16850 km²"]},
        {"name": "人口", "value": ["1270.0万人"]},
        {"name": "行政区类别", "value": ["地级市"]},
    ],
}


def _handler(request: httpx.Request) -> httpx.Response:
    if request.url.host == "www.qiuwenbaike.cn":
        return httpx.Response(200, json=QIUWEN)
    if request.url.host == "baike.baidu.com":
        return httpx.Response(200, json=BAIDU)
    if request.url.host == "www.wikidata.org":
        action = request.url.params.get("action")
        if action == "wbsearchentities":
            return httpx.Response(200, json={"search": [{"id": "Q1"}]})
        if action == "wbgetentities":
            return httpx.Response(
                200,
                json={
                    "entities": {
                        "Q1": _entity(
                            "杭州市",
                            30.25,
                            120.16,
                            P1082=_claim("+11936010"),
                            P2046=[
                                {
                                    "mainsnak": {
                                        "datavalue": {
                                            "value": {
                                                "amount": "+16853.57",
                                                "unit": "http://www.wikidata.org/entity/Q712226",
                                            }
                                        }
                                    }
                                }
                            ],
                        )
                    }
                },
            )
    if request.url.host == "commons.wikimedia.org":
        return httpx.Response(200, json={"query": {"pages": {"1": {"imageinfo": []}}}})
    return httpx.Response(404)


def test_lookup_prefers_qiuwen_and_merges_baidu_facts() -> None:
    async def run():
        async with httpx.AsyncClient(transport=httpx.MockTransport(_handler)) as client:
            return await encyclopedia.lookup(client, "杭州市", 30.25, 120.16, "中国")

    result = asyncio.run(run())
    assert result is not None
    assert result["title"] == "杭州市"
    assert "浙江省的省会" in result["extract"]
    assert result["source"] == "求闻百科 · 百度百科"
    assert result["facts"][0] == {"label": "国家/地区", "value": "中国浙江省"}
    assert result["image_url"] == "https://tu.example/hangzhou.png"


def test_lookup_falls_back_to_baidu() -> None:
    def handler(request: httpx.Request) -> httpx.Response:
        if request.url.host == "www.qiuwenbaike.cn":
            return httpx.Response(404)
        return _handler(request)

    async def run():
        async with httpx.AsyncClient(transport=httpx.MockTransport(handler)) as client:
            return await encyclopedia.lookup(client, "杭州市", 30.25, 120.16, "中国")

    result = asyncio.run(run())
    assert result is not None
    assert result["source"] == "百度百科"
    assert result["description"] == "浙江省辖地级市、省会"
    assert "resize,w_480" in result["image_url"]
    facts = {item["label"]: item["value"] for item in result["facts"]}
    assert facts["面积"] == "16850 km²"
    assert facts["人口"] == "1270.0万人"


def test_lookup_falls_back_to_wikidata_without_wikipedia_html() -> None:
    def handler(request: httpx.Request) -> httpx.Response:
        if request.url.host in {"www.qiuwenbaike.cn", "baike.baidu.com"}:
            return httpx.Response(404)
        return _handler(request)

    async def run():
        async with httpx.AsyncClient(transport=httpx.MockTransport(handler)) as client:
            return await encyclopedia.lookup(client, "杭州市", 30.25, 120.16, "中国")

    result = asyncio.run(run())
    assert result is not None
    assert result["source"] == "Wikidata"
    assert result["extract"] == "杭州市的简介"
    assert result["facts"] == [
        {"label": "国家/地区", "value": "中国"},
        {"label": "人口", "value": "11,936,010"},
        {"label": "面积", "value": "16,854 km²"},
    ]


def test_lookup_rejects_too_far_wikidata_entities() -> None:
    def handler(request: httpx.Request) -> httpx.Response:
        if request.url.host in {"www.qiuwenbaike.cn", "baike.baidu.com"}:
            return httpx.Response(404)
        return _handler(request)

    async def run():
        async with httpx.AsyncClient(transport=httpx.MockTransport(handler)) as client:
            return await encyclopedia.lookup(client, "杭州市", 0.0, 0.0, "中国")

    assert asyncio.run(run()) is None


def test_lookup_rejects_anime_baidu_image() -> None:
    def handler(request: httpx.Request) -> httpx.Response:
        if request.url.host == "www.qiuwenbaike.cn":
            return httpx.Response(
                200,
                json={
                    "query": {
                        "pages": {
                            "1": {
                                "title": "烏魯魯",
                                "extract": "烏魯魯是澳洲北領地的紅色巨岩，又名艾爾斯岩。",
                            }
                        }
                    }
                },
            )
        if request.url.host == "baike.baidu.com":
            return httpx.Response(
                200,
                json={
                    "title": "乌鲁鲁",
                    "desc": "中国动画《神魄》中的角色",
                    "abstract": "乌鲁鲁是动画角色。",
                    "image": "https://bkimg.example/anime.jpg",
                    "url": "https://baike.baidu.com/item/乌鲁鲁",
                    "card": [],
                },
            )
        return _handler(request)

    async def run():
        async with httpx.AsyncClient(transport=httpx.MockTransport(handler)) as client:
            return await encyclopedia.lookup(client, "乌鲁鲁", -25.344, 131.036, "澳大利亚")

    result = asyncio.run(run())
    assert result is not None
    assert result["image_url"] is None
    assert result["facts"] == []
