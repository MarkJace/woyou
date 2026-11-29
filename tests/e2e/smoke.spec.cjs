const { test, expect } = require("@playwright/test");
const path = require("node:path");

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

  const errors = [];
  page.on("pageerror", (error) => errors.push(error.message));

  await page.goto("/");
  await expect(page.locator(".brand")).toContainText("卧游");
  await expect(page.locator("#map canvas")).toBeVisible();
  await expect(page.locator("#layers-btn")).toBeVisible();
  await expect(page.locator("#random-btn")).toBeVisible();
  await expect(page.locator("#random-mode-quick")).toBeVisible();
  await page.selectOption("#random-mode-quick", "city");
  await expect(page.locator("#random-mode")).toHaveValue("city");

  await page.click("#layers-btn");
  await expect(page.locator("#layer-panel")).toBeVisible();
  await expect(page.locator("#annual-section")).toBeVisible();
  await page.click("#close-layers");

  await page.click("#settings-btn");
  await expect(page.locator("#settings-modal")).toBeVisible();
  await page.click("#settings-close");

  const screenshot = await page.screenshot({ fullPage: false });
  await testInfo.attach("home", { body: screenshot, contentType: "image/png" });
  expect(errors).toEqual([]);
});

test("random button queues a jump while the map is still initializing", async ({ page }) => {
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

  await page.goto("/", { waitUntil: "domcontentloaded" });
  const before = await page.locator("#status-coords").textContent();
  await page.click("#random-btn");
  await expect
    .poll(() => page.locator("#status-coords").textContent(), { timeout: 12_000 })
    .not.toBe(before);
});
