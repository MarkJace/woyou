// Run: NODE_PATH=/path/to/node_modules node --experimental-vm-modules tests/test_frontend.cjs
// jsdom is a development-only dependency; no network services or WebGL are required.
const { JSDOM } = require("jsdom");
const vm = require("node:vm");
const fs = require("node:fs");
const path = require("node:path");
const assert = require("node:assert/strict");
const root = path.resolve(__dirname, "..");
const sources = JSON.parse(
  fs.readFileSync(path.join(root, "tests/fixtures/sources.mock.json"), "utf8")
);
const dom = new JSDOM(fs.readFileSync(path.join(root, "woyou/templates/index.html"), "utf8"), {
  url: "http://localhost/",
  runScripts: "outside-only",
});
const win = dom.window;
const context = dom.getInternalVMContext();
const calls = [];
const pending = [];
win.requestAnimationFrame = () => 1;
win.cancelAnimationFrame = () => {};
win.HTMLCanvasElement.prototype.getContext = () => new Proxy({}, { get: () => () => {} });
class MockMap {
  constructor(options) {
    this.style = structuredClone(options.style);
    this.sources = {};
    for (const [id, spec] of Object.entries(this.style.sources)) this.addSource(id, spec);
    this.events = {};
    this.center = { lng: options.center[0], lat: options.center[1] };
    this.zoom = options.zoom;
  }
  on(name, ...args) {
    const cb = args.at(-1);
    if (name === "load") queueMicrotask(cb);
    else (this.events[name] ||= []).push(cb);
  }
  addControl() {}
  resize() {}
  getSource(id) {
    return this.sources[id];
  }
  addSource(id, spec) {
    this.sources[id] = {
      ...spec,
      setTiles(tiles) {
        this.tiles = tiles;
      },
      setData(data) {
        this.data = data;
      },
    };
  }
  removeSource(id) {
    delete this.sources[id];
  }
  getStyle() {
    return this.style;
  }
  getLayer(id) {
    return this.style.layers.find((l) => l.id === id);
  }
  addLayer(layer, before) {
    const i = this.style.layers.findIndex((l) => l.id === before);
    this.style.layers.splice(i < 0 ? this.style.layers.length : i, 0, layer);
  }
  removeLayer(id) {
    this.style.layers = this.style.layers.filter((l) => l.id !== id);
  }
  setLayoutProperty(id, key, value) {
    this.getLayer(id).layout ||= {};
    this.getLayer(id).layout[key] = value;
  }
  getLayoutProperty(id, key) {
    return this.getLayer(id).layout?.[key];
  }
  setPaintProperty(id, key, value) {
    this.getLayer(id).paint[key] = value;
  }
  getCenter() {
    return this.center;
  }
  getZoom() {
    return this.zoom;
  }
  getBounds() {
    return { getWest: () => 119, getEast: () => 123, getSouth: () => 29, getNorth: () => 33 };
  }
  getCanvas() {
    return { style: {} };
  }
  project() {
    return { x: 0, y: 0 };
  }
  flyTo({ center, zoom }) {
    this.center = { lng: center[0], lat: center[1] };
    this.zoom = zoom;
  }
  easeTo() {}
  getPitch() {
    return 0;
  }
  setTerrain(terrain) {
    this.terrain = terrain;
  }
  jumpTo({ center, zoom }) {
    this.center = { lng: center[0], lat: center[1] };
    this.zoom = zoom;
  }
  setStyle(style) {
    this.style = structuredClone(style);
    this.sources = {};
    for (const [id, spec] of Object.entries(this.style.sources)) this.addSource(id, spec);
  }
  off(name, cb) {
    this.events[name] = (this.events[name] || []).filter((fn) => fn !== cb);
  }
  loadWonders(data) {
    this.wonders = data;
  }
  setWondersVisible(visible) {
    this.wondersVisible = visible;
  }
  loadRivers(data) {
    this.rivers = data;
  }
  setRiversVisible(visible) {
    this.riversVisible = visible;
  }
  remove() {
    this.removed = true;
  }
}
class Marker {
  setLngLat() {
    return this;
  }
  addTo() {
    return this;
  }
}
win.maplibregl = { Map: MockMap, Marker, NavigationControl: class {}, ScaleControl: class {} };
const weather = {
  location: { timezone: "Asia/Shanghai" },
  units: { temperature: "°C", wind: "km/h", precipitation: "mm" },
  current: { temp: 20, feels: 20, humidity: 50, wind: 3, precip: 0, icon: "clear", is_day: true },
  hourly: [],
  daily: [],
};
const place = {
  location: {
    name: "上海",
    label: "上海 · 中国",
    city: "上海",
    state: "上海市",
    country: "中国",
    type: "城市",
    lat: 30,
    lon: 120,
  },
  weather,
  city: {
    found: true,
    title: "上海",
    description: "中国直辖市",
    extract: "上海是中华人民共和国直辖市，位于中国东部沿海。",
    url: "https://zh.wikipedia.org/wiki/上海",
    image_url: "",
    facts: [
      { label: "国家/地区", value: "中国" },
      { label: "人口", value: "24,870,895" },
    ],
    source: "Wikidata · 中文维基百科",
  },
};
const cityInfo = place.city;
place.city = null;
place.city_name = "上海";
const riverData = {
  riverCount: 1,
  basinCount: 1,
  details: {
    Amazonas: {
      nameZh: "亚马孙河",
      nameEn: "Amazonas",
      lengthKm: "6400",
      basinKm2: "7050000",
      mouth: "大西洋",
      countries: "巴西、秘鲁",
      description: "世界流量最大的河流。",
      imageQuery: "Amazonas",
    },
  },
  rivers: {
    type: "FeatureCollection",
    features: [
      {
        type: "Feature",
        geometry: {
          type: "LineString",
          coordinates: [
            [-60, 0],
            [-50, 0],
          ],
        },
        properties: {
          kind: "river",
          name: "Amazonas",
          nameEn: "Amazonas",
          nameZh: "亚马孙河",
          detailKey: "Amazonas",
          basinIds: "amazon",
        },
      },
    ],
  },
  basins: {
    type: "FeatureCollection",
    features: [
      {
        type: "Feature",
        geometry: {
          type: "Polygon",
          coordinates: [
            [
              [-65, -5],
              [-45, -5],
              [-45, 5],
              [-65, 5],
              [-65, -5],
            ],
          ],
        },
        properties: { kind: "basin", name: "Amazon", nameZh: "亚马孙河流域", basinId: "amazon" },
      },
    ],
  },
};
const wonders = {
  count: 2,
  mapped: 2,
  items: [
    {
      id: "N01",
      name: "珠穆朗玛峰",
      nameEn: "Mount Everest",
      category: "natural",
      categoryLabel: "自然奇观",
      group: "mountain",
      groupLabel: "山地",
      type: "极高山",
      location: "中国 / 尼泊尔",
      lon: 86.925,
      lat: 27.9881,
      description: "大地的最高点。",
    },
    {
      id: "M01",
      name: "长城",
      nameEn: "Great Wall",
      category: "manmade",
      categoryLabel: "人造奇观",
      group: "engineering",
      groupLabel: "工程",
      type: "军事防御工程",
      location: "中国",
      lon: 116.5704,
      lat: 40.4319,
      description: "横亘北方的古代防御工程。",
    },
  ],
};
win.fetch = async (url) => {
  calls.push(url);
  if (url.includes("/place?") && win.deferPlace)
    return new Promise((resolve) =>
      pending.push(() => resolve({ ok: true, json: async () => place }))
    );
  let data = {};
  if (url.endsWith("/config"))
    data = {
      sources,
      default_view: { lat: 31, lon: 121, zoom: 4 },
      streetview: { providers: ["kartaview"], default: "kartaview" },
    };
  else if (url.includes("/health"))
    data = {
      checked_at: "2026-01-01T00:00:00+00:00",
      summary: { ok: 1, total: 1 },
      sources: [
        {
          id: "osm",
          name: "OSM",
          category: "base",
          group: "",
          internal: false,
          ok: true,
          latency_ms: 10,
          error: null,
        },
      ],
    };
  else if (url.includes("/api/v1/bookmarks"))
    data = {
      bookmarks: [
        {
          id: 1,
          lat: 30,
          lon: 120,
          zoom: 10,
          title: "西湖",
          note: "",
          created_at: "2026-01-01T00:00:00+00:00",
        },
      ],
      count: 1,
    };
  else if (url.includes("/api/v1/visits")) data = { visits: [], count: 0 };
  else if (url.includes("/api/v1/cache"))
    data = {
      total_tiles: 3,
      total_disk_bytes: 4096,
      budget_mb: 512,
      data_dir: "/tmp/woyou",
      sources: [{ key: "osm", source: "osm", tiles: 3, bytes: 4096, disk_bytes: 4096 }],
    };
  else if (url.includes("/api/v1/export/estimate"))
    data = {
      total: 12,
      max_tiles: 4000,
      too_many: false,
      sources: [{ id: "osm", name: "OSM", tiles: 12 }],
    };
  else if (url.includes("/api/v1/export"))
    data = {
      id: "job1",
      status: "running",
      total: 12,
      done: 0,
      failed: 0,
      sources: ["osm"],
      zooms: [8, 12],
      created_at: 0,
      error: null,
      bytes: 0,
    };
  else if (url.includes("/static/data/rivers.json")) data = riverData;
  else if (url.includes("/static/data/wonders.json")) data = wonders;
  else if (url.includes("/place?")) data = place;
  else if (url.includes("/city?")) data = { city: cityInfo, city_name: "上海" };
  else if (url.includes("/weather?")) data = weather;
  else if (url.includes("/reverse?")) data = { label: "上海" };
  else if (url.includes("/radar"))
    data = { host: "https://example.test", frames: [{ time: 1, path: "/radar", kind: "past" }] };
  else if (url.includes("/search?"))
    data = { results: [{ name: "杭州", label: "杭州", lat: 30.2, lon: 120.1 }] };
  else if (url.includes("/grid?"))
    data = {
      kind: new URL(url, win.location).searchParams.get("kind"),
      bounds: { south: 29, north: 33, west: 119, east: 123 },
      nx: 12,
      ny: 9,
      values: [],
      u: [],
      v: [],
      min: 0,
      max: 1,
    };
  return { ok: true, json: async () => data };
};
const modules = new Map();
async function load(filename) {
  filename = path.resolve(filename);
  if (modules.has(filename)) return modules.get(filename);
  let code = fs.readFileSync(filename, "utf8");
  if (filename.endsWith("/app.js"))
    code +=
      "\nglobalThis.testHooks={state,handleMapClick,selectSearchResult,handleMoveEnd,setUnits,formatCoords,openWonder,openWonderById,openRiver};";
  const mod = new vm.SourceTextModule(code, { context, identifier: filename });
  modules.set(filename, mod);
  await mod.link((specifier, parent) =>
    load(path.resolve(path.dirname(parent.identifier), specifier))
  );
  return mod;
}
const flush = () => new Promise((resolve) => setImmediate(resolve));
const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
async function click(selector) {
  const el = win.document.querySelector(selector);
  assert.ok(el, selector);
  el.click();
  await flush();
}
const hidden = () => win.document.getElementById("weather-card").classList.contains("hidden");
(async () => {
  const mod = await load(path.join(root, "woyou/static/js/app.js"));
  await mod.evaluate();
  await flush();
  const { state, handleMapClick, selectSearchResult, handleMoveEnd, setUnits, formatCoords } =
    win.testHooks;
  assert.ok(state.map, "application initialized");
  await wait(30);
  assert.ok(hidden(), "card starts hidden");
  assert.equal(state.wonders.length, 2);
  assert.equal(state.map.map.getSource("wonders").data.features.length, 2);
  const wondersButton = win.document.getElementById("wonders-btn");
  assert.ok(wondersButton.classList.contains("active"));
  await click("#wonders-btn");
  assert.equal(state.wondersVisible, false);
  assert.equal(win.document.getElementById("wonders-toggle").checked, false);
  await click("#wonders-btn");
  assert.equal(state.wondersVisible, true);
  assert.ok(win.document.getElementById("wonders-toggle").checked);
  await click("#wonders-toggle");
  assert.equal(state.wondersVisible, false);
  assert.equal(state.map.wondersVisible, false);
  await click("#wonders-toggle");
  assert.equal(state.wondersVisible, true);
  const { openWonder } = win.testHooks;
  openWonder(state.wonders[0]);
  await wait(30);
  assert.ok(!win.document.getElementById("wonder-panel").classList.contains("hidden"));
  assert.equal(win.document.getElementById("wonder-title").textContent, "珠穆朗玛峰");
  assert.equal(win.document.getElementById("wonder-badge").textContent, "自然奇观");
  await click("#wonder-close");
  assert.ok(win.document.getElementById("wonder-panel").classList.contains("hidden"));
  assert.equal(calls.filter((x) => x.includes("/place?")).length, 0, "no place request at startup");
  handleMapClick({ lat: 30, lng: 120 });
  await wait(30);
  await flush();
  assert.equal(hidden(), false, "map click opens the place panel");
  assert.ok(
    calls.some((x) => x.includes("/place?")),
    "place panel requests location + weather + city"
  );
  assert.equal(win.document.getElementById("wx-temp").textContent, "20");
  assert.equal(win.document.getElementById("place-kind").textContent, "城市");
  assert.equal(win.document.getElementById("city-title").textContent, "上海");
  assert.ok(
    !win.document.getElementById("city-card").classList.contains("hidden"),
    "city encyclopedia is visible for a city"
  );
  await click("#wx-close");
  assert.ok(hidden());
  handleMapClick({ lat: 30, lng: 120 }, { name: "杭州" });
  await wait(30);
  const lastPlaceCall = calls.filter((url) => url.includes("/place?")).at(-1);
  assert.ok(
    decodeURIComponent(lastPlaceCall).includes("name=杭州"),
    "city label name is forwarded to the place API"
  );
  await click("#wx-close");
  setUnits("imperial");
  await flush();
  assert.ok(hidden(), "unit change does not reopen dismissed panel");

  await click('[data-id="temperature"]');
  assert.equal(state.overlays.kind, "temperature");
  assert.equal(state.overlays.wind, true);
  assert.equal(
    win.document.querySelector('[data-id="temperature"]').getAttribute("aria-pressed"),
    "true"
  );
  assert.ok(hidden(), "enabling layer alone does not open panel");
  handleMapClick({ lat: 30, lng: 120 });
  await wait(30);
  assert.equal(hidden(), false);
  await click("#wx-close");
  await click('[data-id="airquality"]');
  assert.equal(state.overlays.wind, false);
  assert.equal(state.overlays.kind, "air");
  await click('[data-id="temperature"]');
  assert.equal(state.overlays.wind, true);
  await click('[data-id="temperature"]');
  assert.equal(state.overlays.wind, false);
  assert.equal(state.overlays.kind, null);
  assert.ok(hidden());

  selectSearchResult({ name: "杭州", lat: 30, lon: 120 });
  await wait(30);
  assert.equal(hidden(), false, "search selection opens place panel");
  await click("#wx-close");
  await click("#weather-inspect-btn");
  await wait(30);
  assert.equal(hidden(), false, "weather tool opens place panel at map center");
  await click("#weather-inspect-btn");
  assert.equal(hidden(), false, "turning off weather overlay keeps place panel");
  await click("#wx-close");

  await click('[data-id="radar"]');
  assert.equal(state.radar.enabled, true);
  assert.equal(
    win.document.querySelector('[data-id="radar"]').getAttribute("aria-pressed"),
    "true"
  );
  handleMapClick({ lat: 31, lng: 121 });
  await wait(30);
  assert.equal(hidden(), false);
  await click("#timeline-close");
  assert.equal(hidden(), false, "closing radar does not close place panel");
  await click("#wx-close");

  await click("#labels-btn");
  assert.equal(state.labels, false);
  assert.equal(state.map.map.getSource("base-osm").tiles[0], "/tiles/esri-light/{z}/{x}/{y}");
  assert.equal(
    state.map.map.getSource("base-esri-topo").maxzoom,
    13,
    "clean terrain is overzoomed from supported level"
  );
  assert.equal(state.map.map.getSource("base-esri-light").maxzoom, 16);
  assert.equal(state.map.map.getLayoutProperty("labels-city", "visibility"), "none");
  await click("#labels-btn");
  assert.equal(state.labels, true);
  assert.equal(state.map.map.getSource("base-osm").tiles[0], "/tiles/osm/{z}/{x}/{y}");
  assert.equal(state.map.map.getLayoutProperty("labels-city", "visibility"), "visible");
  await state.map.setBase("osm");
  assert.equal(
    state.map.map.getLayoutProperty("labels-city", "visibility"),
    "none",
    "avoid duplicate street labels"
  );
  await state.map.setBase("esri-light");
  assert.equal(state.map.map.getLayoutProperty("labels-city", "visibility"), "visible");
  await state.map.setBase("esri-imagery");
  assert.equal(state.map.map.getLayoutProperty("labels-city", "visibility"), "visible");
  await click("#layers-btn");
  assert.equal(win.document.querySelector("#layers-btn").getAttribute("aria-expanded"), "true");
  await click("#composite-toggle");
  assert.ok(
    win.document.querySelector("#base-list .layer-text"),
    "base choices retain text in composite mode"
  );
  await click("#close-layers");
  assert.equal(win.document.querySelector("#layers-btn").getAttribute("aria-expanded"), "false");

  // Late place responses must not reopen a panel the user already closed.
  win.deferPlace = true;
  handleMapClick({ lat: 32, lng: 122 });
  await wait(10);
  await click("#wx-close");
  pending.forEach((resolve) => resolve());
  await flush();
  assert.ok(hidden());

  // ---- 海拔高度图层 ----
  const elevationToggle = win.document.getElementById("elevation-toggle");
  assert.equal(elevationToggle.checked, false);
  await click("#elevation-toggle");
  assert.equal(state.elevation, true);
  assert.equal(state.map.map.getLayoutProperty("overlay-gibs-elevation", "visibility"), "visible");
  const elevationOpacity = win.document.getElementById("elevation-opacity");
  elevationOpacity.value = "80";
  elevationOpacity.dispatchEvent(new win.Event("input", { bubbles: true }));
  await flush();
  assert.equal(state.elevationOpacity, 0.8);
  await click("#elevation-toggle");
  assert.equal(state.elevation, false);
  assert.equal(state.map.map.getLayoutProperty("overlay-gibs-elevation", "visibility"), "none");

  // ---- 河流图层 ----
  assert.equal(state.rivers, false);
  await click("#river-btn");
  await wait(30);
  assert.equal(state.rivers, true);
  assert.equal(state.map.riversVisible, true);
  assert.ok(state.map.map.getLayer("river-hit"));
  assert.equal(win.document.getElementById("rivers-toggle").checked, true);
  const { openRiver } = win.testHooks;
  openRiver({
    name: "Amazonas",
    nameEn: "Amazonas",
    nameZh: "亚马孙河",
    detailKey: "Amazonas",
    basinIds: "amazon",
  });
  await wait(30);
  assert.equal(state.map.selectedBasinIds.join(","), "amazon");
  assert.equal(
    state.map.map.getSource("selected-basins").data.features[0].properties.basinId,
    "amazon"
  );
  assert.equal(win.document.getElementById("wonder-title").textContent, "亚马孙河");
  assert.equal(win.document.getElementById("wonder-badge").textContent, "河流");
  assert.ok(
    [...win.document.querySelectorAll("#wonder-facts .wonder-fact")].some((el) =>
      el.textContent.includes("6400 km")
    )
  );
  await click("#wonder-close");
  assert.equal(state.map.selectedBasinIds.length, 0);
  await click("#river-btn");
  assert.equal(state.rivers, false);
  assert.equal(win.document.getElementById("rivers-toggle").checked, false);

  // ---- 分享链接 ----
  let copied = "";
  Object.defineProperty(win.navigator, "clipboard", {
    value: {
      writeText: async (text) => {
        copied = text;
      },
    },
    configurable: true,
  });
  await click("#share-btn");
  assert.ok(copied.includes("lat="), "share link contains the current view");
  assert.ok(copied.includes("base="), "share link contains the base map");

  // ---- 收藏与足迹 ----
  await click("#bookmarks-btn");
  await wait(30);
  assert.ok(!win.document.getElementById("bookmarks-panel").classList.contains("hidden"));
  assert.equal(win.document.querySelectorAll("#bm-list .bm-row").length, 1);
  await click("#bm-add");
  assert.ok(!win.document.getElementById("bm-form").classList.contains("hidden"));
  win.document.getElementById("bm-title").value = "西湖";
  win.document
    .getElementById("bm-form")
    .dispatchEvent(new win.Event("submit", { bubbles: true, cancelable: true }));
  await wait(30);
  await flush();
  assert.ok(calls.filter((url) => url === "/api/v1/bookmarks").length >= 2, "bookmark saved");
  await click("#bookmarks-close");

  // ---- 年度时间轴 ----
  const annualRange = win.document.getElementById("annual-range");
  assert.equal(annualRange.max, "7");
  annualRange.value = "7";
  annualRange.dispatchEvent(new win.Event("input", { bubbles: true }));
  await wait(240);
  await flush();
  assert.equal(state.base, "eox-s2cloudless-2024");
  assert.ok(win.location.search.includes("base=eox-s2cloudless-2024"));

  // ---- 卷帘对比 ----
  const compareToggle = win.document.getElementById("compare-toggle");
  compareToggle.checked = true;
  compareToggle.dispatchEvent(new win.Event("change", { bubbles: true }));
  await flush();
  assert.ok(win.document.body.classList.contains("comparing"));
  assert.ok(!win.document.getElementById("compare-divider").classList.contains("hidden"));
  compareToggle.checked = false;
  compareToggle.dispatchEvent(new win.Event("change", { bubbles: true }));
  await flush();
  assert.ok(!win.document.body.classList.contains("comparing"));

  // ---- 缓存管理 ----
  await click("#settings-btn");
  await wait(30);
  assert.ok(win.document.querySelectorAll("#cache-list .cache-row").length >= 1);
  assert.equal(win.document.getElementById("cache-budget").value, "512");

  // ---- 坐标格式 ----
  state.coordFormat = "dms";
  assert.ok(formatCoords(31.2304, 121.4737).includes("31°13′"));
  state.coordFormat = "dd";

  // ---- 测量 ----
  await click("#measure-btn");
  handleMapClick({ lat: 30, lng: 120 });
  handleMapClick({ lat: 30.01, lng: 120.01 });
  await flush();
  assert.notEqual(win.document.getElementById("measure-value").textContent, "—");
  await click('[data-measure="area"]');
  handleMapClick({ lat: 30.02, lng: 120.02 });
  handleMapClick({ lat: 30.03, lng: 120.01 });
  handleMapClick({ lat: 30.01, lng: 120.03 });
  await flush();
  assert.ok(win.document.getElementById("measure-extra").textContent.includes("周长"));
  await click("#measure-close");

  // ---- 地形 ----
  await click("#terrain-btn");
  await flush();
  assert.equal(state.terrain, true);
  assert.equal(state.hillshade, true);
  assert.equal(state.map.map.getLayoutProperty("hillshade", "visibility"), "visible");
  await click("#terrain-btn");
  await flush();
  assert.equal(state.terrain, false);

  // ---- 离线导出 ----
  await click("#export-btn");
  await wait(340);
  assert.ok(win.document.getElementById("export-estimate").textContent.includes("12"));
  assert.ok(win.document.querySelectorAll("#export-sources input").length >= 2);
  await click("#export-close");

  // ---- 随机传送按钮与范围同步 ----
  const randomQuick = win.document.getElementById("random-mode-quick");
  const randomSettings = win.document.getElementById("random-mode");
  assert.ok(randomQuick, "random quick select exists");
  assert.equal(randomQuick.value, state.randomMode);
  randomQuick.value = "city";
  randomQuick.dispatchEvent(new win.Event("change", { bubbles: true }));
  await flush();
  assert.equal(state.randomMode, "city");
  assert.equal(randomSettings.value, "city");
  randomSettings.value = "any";
  randomSettings.dispatchEvent(new win.Event("change", { bubbles: true }));
  await flush();
  assert.equal(randomQuick.value, "any");
  assert.ok(win.document.getElementById("random-btn").getAttribute("data-tooltip").includes("R"));
  const beforeRandom = { ...state.map.map.center };
  await click("#random-btn");
  await flush();
  assert.notDeepEqual(state.map.map.center, beforeRandom);

  console.log(
    "Frontend interactions passed: layers/weather/radar, place panel/city, share link, bookmarks, annual timeline, compare, cache, measure, terrain, export, random teleport, world wonders."
  );
  dom.window.close();
})().catch((error) => {
  console.error(error);
  dom.window.close();
  process.exitCode = 1;
});
