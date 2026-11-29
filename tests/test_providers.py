"""Provider 解析测试：全部使用 httpx.MockTransport，不访问外网。"""

from __future__ import annotations

import asyncio

import httpx

from woyou.providers import geocode, grid, radar, streetview, weather


def _client(handler):
    return httpx.AsyncClient(transport=httpx.MockTransport(handler))


def _weather_payload() -> dict:
    hours = [f"2026-01-01T{hour:02d}:00" for hour in range(10, 24)]
    hours += [f"2026-01-02T{hour:02d}:00" for hour in range(0, 10)]
    days = [f"2026-01-{day:02d}" for day in range(1, 8)]
    return {
        "latitude": 31.2,
        "longitude": 121.4,
        "timezone": "Asia/Shanghai",
        "timezone_abbreviation": "CST",
        "elevation": 4,
        "current_units": {
            "temperature_2m": "°C",
            "wind_speed_10m": "km/h",
            "precipitation": "mm",
            "pressure_msl": "hPa",
        },
        "current": {
            "time": "2026-01-01T10:00",
            "temperature_2m": 20.4,
            "relative_humidity_2m": 60,
            "apparent_temperature": 21.2,
            "is_day": 1,
            "precipitation": 0.0,
            "weather_code": 2,
            "cloud_cover": 40,
            "pressure_msl": 1012.3,
            "wind_speed_10m": 12.5,
            "wind_direction_10m": 180,
            "wind_gusts_10m": 20.1,
        },
        "hourly": {
            "time": hours,
            "temperature_2m": [20.0] * len(hours),
            "precipitation_probability": [10] * len(hours),
            "precipitation": [0.0] * len(hours),
            "weather_code": [2] * len(hours),
            "wind_speed_10m": [11.0] * len(hours),
        },
        "daily": {
            "time": days,
            "weather_code": [2] * len(days),
            "temperature_2m_max": [24.0] * len(days),
            "temperature_2m_min": [14.0] * len(days),
            "sunrise": ["2026-01-01T06:50"] * len(days),
            "sunset": ["2026-01-01T17:10"] * len(days),
            "precipitation_probability_max": [10] * len(days),
            "wind_speed_10m_max": [18.0] * len(days),
        },
    }


def test_weather_parsing() -> None:
    def handler(request: httpx.Request) -> httpx.Response:
        assert request.url.params["timezone"] == "auto"
        return httpx.Response(200, json=_weather_payload())

    async def run() -> dict:
        async with _client(handler) as client:
            return await weather.fetch_weather(client, 31.2, 121.4, "metric")

    data = asyncio.run(run())
    assert data["current"]["temp"] == 20.4
    assert data["current"]["label"] == "多云"
    assert data["current"]["wind_dir"] == "南风"
    assert data["units"]["temperature"] == "°C"
    assert len(data["hourly"]) == 24
    assert data["hourly"][0]["time"] == "2026-01-01T10:00"
    assert len(data["daily"]) == 7
    assert data["daily"][0]["temp_max"] == 24.0


def test_weather_imperial_parameters() -> None:
    seen: dict[str, str] = {}

    def handler(request: httpx.Request) -> httpx.Response:
        seen.update(dict(request.url.params))
        return httpx.Response(200, json=_weather_payload())

    async def run() -> dict:
        async with _client(handler) as client:
            return await weather.fetch_weather(client, 31.2, 121.4, "imperial")

    asyncio.run(run())
    assert seen["temperature_unit"] == "fahrenheit"
    assert seen["wind_speed_unit"] == "mph"
    assert seen["precipitation_unit"] == "inch"


def test_grid_temperature_and_wind() -> None:
    def handler(request: httpx.Request) -> httpx.Response:
        count = len(request.url.params["latitude"].split(","))
        if "wind_speed_10m" in request.url.params["current"]:
            rows = [
                {"current": {"wind_speed_10m": 10.0, "wind_direction_10m": 90}}
                for _ in range(count)
            ]
        else:
            rows = [{"current": {"temperature_2m": 20.0 + index % 3}} for index in range(count)]
        return httpx.Response(200, json=rows)

    async def run() -> tuple[dict, dict]:
        async with _client(handler) as client:
            temperature = await grid.fetch_grid(client, "temperature", 29, 119, 33, 123, 12, 9)
            wind = await grid.fetch_grid(client, "wind", 29, 119, 33, 123, 12, 9)
            return temperature, wind

    temperature, wind = asyncio.run(run())
    assert temperature["nx"] == 12 and temperature["ny"] == 9
    assert len(temperature["values"]) == 9
    assert temperature["min"] == 20.0
    assert wind["u"][0][0] < 0
    assert abs(wind["v"][0][0]) < 0.01
    assert wind["max"] == 10.0


def test_grid_air_quality() -> None:
    def handler(request: httpx.Request) -> httpx.Response:
        count = len(request.url.params["latitude"].split(","))
        return httpx.Response(
            200,
            json=[{"current": {"us_aqi": 42, "pm2_5": 12.5}} for _ in range(count)],
        )

    async def run() -> dict:
        async with _client(handler) as client:
            return await grid.fetch_grid(client, "air", 29, 119, 33, 123, 12, 9)

    data = asyncio.run(run())
    assert data["values"][0][0] == 42
    assert data["pm25"][0][0] == 12.5
    assert data["unit"] == "US AQI"


def test_geocode_falls_back_to_photon() -> None:
    def handler(request: httpx.Request) -> httpx.Response:
        if request.url.host == "geocoding-api.open-meteo.com":
            return httpx.Response(503)
        return httpx.Response(
            200,
            json={
                "type": "FeatureCollection",
                "features": [
                    {
                        "type": "Feature",
                        "geometry": {"type": "Point", "coordinates": [120.1, 30.2]},
                        "properties": {
                            "name": "杭州",
                            "city": "杭州",
                            "state": "浙江",
                            "country": "中国",
                            "osm_value": "city",
                        },
                    }
                ],
            },
        )

    async def run() -> list[dict]:
        async with _client(handler) as client:
            return await geocode.search(client, "杭州")

    results = asyncio.run(run())
    assert results[0]["name"] == "杭州"
    assert results[0]["lat"] == 30.2 and results[0]["lon"] == 120.1


def test_reverse_falls_back_to_photon() -> None:
    def handler(request: httpx.Request) -> httpx.Response:
        if request.url.host == "api.bigdatacloud.net":
            return httpx.Response(500)
        return httpx.Response(
            200,
            json={
                "type": "FeatureCollection",
                "features": [
                    {
                        "type": "Feature",
                        "geometry": {"type": "Point", "coordinates": [120.1, 30.2]},
                        "properties": {
                            "name": "西湖",
                            "city": "杭州",
                            "state": "浙江",
                            "country": "中国",
                        },
                    }
                ],
            },
        )

    async def run() -> dict:
        async with _client(handler) as client:
            return await geocode.reverse(client, 30.2, 120.1)

    data = asyncio.run(run())
    assert data["name"] == "杭州"
    assert "浙江" in data["label"]


def test_radar_frames() -> None:
    payload = {
        "host": "https://radar.example",
        "generated": 1,
        "radar": {
            "past": [{"time": index, "path": f"/past/{index}"} for index in range(10)],
            "nowcast": [{"time": 20, "path": "/now/0"}, {"time": 30, "path": "/now/1"}],
        },
    }
    handler = lambda request: httpx.Response(200, json=payload)  # noqa: E731

    async def run() -> dict:
        async with _client(handler) as client:
            return await radar.fetch_radar(client)

    data = asyncio.run(run())
    assert len(data["frames"]) == 10
    assert [frame["kind"] for frame in data["frames"][-2:]] == ["nowcast", "nowcast"]
    assert data["host"] == "https://radar.example"


def test_kartaview_image_urls() -> None:
    def handler(request: httpx.Request) -> httpx.Response:
        return httpx.Response(
            200,
            json={"result": {"data": {"imageProcUrl": "https://img.example/proc.jpg"}}},
        )

    async def run() -> list[str]:
        async with _client(handler) as client:
            return await streetview.image_urls(client, "123")

    assert asyncio.run(run()) == ["https://img.example/proc.jpg"]
