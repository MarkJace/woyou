const { test, expect } = require("@playwright/test");
const path = require("node:path");

const placePayload = {
  location: {
    name: "杭州",
    label: "杭州 · 浙江省 · 中国",
    city: "杭州",
    state: "浙江省",
    country: "中国",
    type: "城市",
    lat: 30.25,
    lon: 120.16,
  },
  weather: {
    location: { timezone: "Asia/Shanghai", timezone_abbreviation: "CST" },
    units: { temperature: "°C", wind: "km/h", precipitation: "mm" },
    current: {
      temp: 20,
      feels: 20,
      humidity: 50,
      wind: 3,
      precip: 0,
      icon: "clear",
      is_day: true,
      label: "晴",
      time: "2026-01-01T12:00",
    },
    hourly: [],
    daily: [],
  },
  city: null,
  city_name: "杭州",
};

const cityPayload = {
  found: true,
  title: "杭州",
  description: "浙江省省会",
  extract: "杭州是浙江省省会，位于中国东部。",
  url: "https://zh.wikipedia.org/wiki/杭州",
  image_url: "https://tu.zhongwen.wiki/images/example.png",
  image_page: "https://www.qiuwenbaike.cn/wiki/杭州市",
  facts: [
    { label: "国家/地区", value: "中国" },
    { label: "人口", value: "11,936,010" },
  ],
  source: "Wikidata · 维基百科",
};

async function mockPlace(page) {
  await page.route("**/api/v1/place**", (route) => route.fulfill({ json: placePayload }));
  await page.route("**/api/v1/city?**", (route) =>
    route.fulfill({ json: { city: cityPayload, city_name: "杭州" } })
  );
  await page.route("**/api/v1/city/image**", (route) =>
    route.fulfill({
      path: path.resolve(__dirname, "../fixtures/tile.png"),
      contentType: "image/png",
    })
  );
}

test("home shell, layer panel and settings render", async ({ page }, testInfo) => {
  await page.route("**/tiles/**", (route) =>
    route.fulfill({
      path: path.resolve(__dirname, "../fixtures/tile.png"),
      contentType: "image/png",
    })
  );
  await page.route("**/api/v1/health**", (route) =>
    route.fulfill({
      json: {
        checked_at: "2026-01-01T00:00:00+00:00",
        summary: { ok: 1, total: 1 },
        sources: [],
      },
    })
  );
  await mockPlace(page);

  const errors = [];
  page.on("pageerror", (error) => errors.push(error.message));

  await page.goto("/");
  await expect(page.locator(".brand")).toContainText("卧游");
  await expect(page.locator("#map canvas")).toBeVisible();
  await expect(page.locator("#layers-btn")).toBeVisible();
  await expect(page.locator("#random-btn")).toBeVisible();
  await expect(page.locator("#wonders-btn")).toBeVisible();
  await expect(page.locator("#nature-btn")).toBeVisible();
  await expect(page.locator("#amap-btn")).toBeVisible();
  await expect(page.locator("#random-mode-quick")).toBeVisible();
  await page.selectOption("#random-mode-quick", "city");
  await expect(page.locator("#random-mode")).toHaveValue("city");

  await page.click("#layers-btn");
  await expect(page.locator("#layer-panel")).toBeVisible();
  await expect(page.locator("#annual-section")).toBeVisible();
  await expect(page.locator("#nature-btn")).toBeVisible();
  await page.check("#rivers-toggle");
  await expect(page.locator("#rivers-toggle")).toBeChecked();
  await page.uncheck("#rivers-toggle");

  await page.click("#nature-btn");
  await expect(page.locator("#nature-panel")).toBeVisible();
  // 自定义开关的原生 checkbox 被视觉 span 覆盖，点击 label/span 而不是 input。
  for (const id of [
    "nature-rivers-toggle",
    "nature-volcanoes-toggle",
    "nature-lakes-toggle",
    "nature-mountains-toggle",
    "nature-basins-toggle",
    "nature-deserts-toggle",
    "nature-rainforests-toggle",
    "nature-grasslands-toggle",
    "nature-permafrost-toggle",
  ]) {
    await page.click(`#${id} + span`);
    await expect(page.locator(`#${id}`)).toBeChecked();
    await page.click(`#${id} + span`);
    await expect(page.locator(`#${id}`)).not.toBeChecked();
  }
  await page.click("#nature-close");
  await page.click("#layers-btn");
  await page.check("#elevation-toggle");
  await expect(page.locator("#elevation-toggle")).toBeChecked();
  await page.uncheck("#elevation-toggle");
  await page.click("#close-layers");

  await page.click("#settings-btn");
  await expect(page.locator("#settings-modal")).toBeVisible();
  await expect(page.locator("#amap-key")).toBeVisible();
  await expect(page.locator("#amap-open")).toBeVisible();
  await expect(page.locator("#amap-clear")).toBeVisible();
  await page.click("#settings-close");

  const screenshot = await page.screenshot({ fullPage: false });
  await testInfo.attach("home", { body: screenshot, contentType: "image/png" });
  expect(errors).toEqual([]);
});

test("random button queues a jump while the map is still initializing", async ({
  page,
}, testInfo) => {
  await page.route("**/tiles/**", (route) =>
    route.fulfill({
      path: path.resolve(__dirname, "../fixtures/tile.png"),
      contentType: "image/png",
    })
  );
  await page.route("**/api/v1/health**", (route) =>
    route.fulfill({
      json: {
        checked_at: "2026-01-01T00:00:00+00:00",
        summary: { ok: 1, total: 1 },
        sources: [],
      },
    })
  );
  await mockPlace(page);

  const configLoaded = page.waitForResponse((response) =>
    response.url().includes("/api/v1/config")
  );
  await page.goto("/", { waitUntil: "domcontentloaded" });
  await configLoaded;
  const before = await page.locator("#status-coords").textContent();
  await page.locator("#random-btn").click();
  await expect
    .poll(() => page.locator("#status-coords").textContent(), { timeout: 12_000 })
    .not.toBe(before);
  await expect(page.locator("#weather-card")).toBeVisible();
  await expect(page.locator("#city-title")).toHaveText("杭州");
  await expect(page.locator("#place-kind")).toHaveText("城市");
  await expect(page.locator("#city-image")).toBeVisible();
  expect(await page.locator("#city-image").evaluate((img) => img.naturalWidth)).toBeGreaterThan(0);
  const panelShot = await page.screenshot({ fullPage: false });
  await testInfo.attach("place-panel", { body: panelShot, contentType: "image/png" });
});

test("wonder marker opens its detail card with an image", async ({ page }) => {
  await page.route("**/tiles/**", (route) =>
    route.fulfill({
      path: path.resolve(__dirname, "../fixtures/tile.png"),
      contentType: "image/png",
    })
  );
  await page.route("**/api/v1/health**", (route) =>
    route.fulfill({
      json: {
        checked_at: "2026-01-01T00:00:00+00:00",
        summary: { ok: 1, total: 1 },
        sources: [],
      },
    })
  );
  await mockPlace(page);

  await page.goto("/?lat=27.9881&lon=86.925&zoom=8", {
    waitUntil: "domcontentloaded",
  });
  await expect(page.locator("#wonders-count")).toHaveText("150 个点", {
    timeout: 10_000,
  });
  const mapBox = await page.locator("#map").boundingBox();
  await page.mouse.click(mapBox.x + mapBox.width / 2, mapBox.y + mapBox.height / 2);
  await expect(page.locator("#wonder-panel")).toBeVisible();
  await expect(page.locator("#wonder-title")).toHaveText("珠穆朗玛峰");
  await expect(page.locator("#wonder-image")).toBeVisible();
  expect(await page.locator("#wonder-image").evaluate((img) => img.naturalWidth)).toBeGreaterThan(
    0
  );
});
