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
  queryRenderedFeatures() {
    return [];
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
class Popup {
  setLngLat() {
    return this;
  }
  setDOMContent(element) {
    this.element = element;
    return this;
  }
  addTo() {
    return this;
  }
  remove() {
    this.removed = true;
  }
}
win.maplibregl = {
  Map: MockMap,
  Marker,
  Popup,
  NavigationControl: class {},
  ScaleControl: class {},
};

class MockAmapMap {
  constructor(container, options) {
    this.container = container;
    this.options = options;
    this.center = options.center;
    win.amapOptions = options;
    win.amapMap = this;
  }
  addControl() {}
  setCenter(center) {
    this.center = center;
  }
  setMapStyle(style) {
    this.style = style;
  }
  destroy() {
    this.destroyed = true;
  }
}
win.AMap = {
  Map: MockAmapMap,
  Marker: class {
    setMap() {}
    setPosition() {}
  },
  ToolBar: class {},
  Scale: class {},
  ControlBar: class {},
  MapType: class {},
  plugin: (names, callback) => callback(),
};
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
const volcanoData = {
  title: "世界主要火山",
  count: 2,
  items: [
    {
      id: "V01",
      name: "富士山",
      nameEn: "Mount Fuji",
      country: "日本",
      location: "日本 · 本州",
      lat: 35.3606,
      lon: 138.7274,
      type: "层状火山",
      elevation: 3776,
      lastEruption: "1707 年",
      status: "休眠",
      description: "日本最高峰，近乎完美的层状火山锥。",
      imageQuery: "富士山",
    },
    {
      id: "V90",
      name: "长白山天池",
      nameEn: "Changbaishan",
      country: "中国",
      location: "中国 · 吉林 / 朝鲜",
      lat: 42.006,
      lon: 128.055,
      type: "破火山口",
      elevation: 2744,
      lastEruption: "1903 年",
      status: "休眠",
      description: "中朝边境的破火山口。",
      imageQuery: "长白山天池",
    },
  ],
};

const lakeData = {
  title: "全球主要湖泊",
  count: 2,
  items: [
    {
      id: "L01",
      name: "里海",
      nameEn: "Caspian Sea",
      location: "哈萨克斯坦 / 俄罗斯 / 伊朗",
      lat: 41.5,
      lon: 51.0,
      type: "咸水湖",
      areaKm2: 371000,
      maxDepthM: 1025,
      elevationM: -28,
      description: "世界面积最大的内陆水体。",
      imageQuery: "里海",
    },
    {
      id: "L02",
      name: "苏必利尔湖",
      nameEn: "Lake Superior",
      location: "美国 / 加拿大",
      lat: 47.7,
      lon: -87.5,
      type: "淡水湖",
      areaKm2: 82100,
      maxDepthM: 406,
      elevationM: 183,
      description: "北美五大湖中面积最大的一座。",
      imageQuery: "苏必利尔湖",
    },
  ],
};

const mountainData = {
  title: "全球主要山峰与山脉",
  count: 2,
  items: [
    {
      id: "M001",
      name: "珠穆朗玛峰",
      nameEn: "Mount Everest",
      kind: "peak",
      type: "极高山峰",
      location: "中国 / 尼泊尔",
      range: "喜马拉雅山脉",
      lat: 27.9881,
      lon: 86.925,
      elevation: 8848.86,
      highestPoint: "",
      description: "地球海拔最高点。",
      imageQuery: "珠穆朗玛峰",
    },
    {
      id: "M077",
      name: "喜马拉雅山脉",
      nameEn: "Himalayas",
      kind: "range",
      type: "山脉",
      location: "亚洲",
      range: "",
      lat: 28.0,
      lon: 86.0,
      elevation: 8848.86,
      highestPoint: "珠穆朗玛峰",
      description: "亚洲南部的大型山脉。",
      imageQuery: "喜马拉雅山脉",
    },
  ],
};

const basinData = {
  title: "世界主要盆地",
  count: 2,
  items: [
    {
      id: "B01",
      name: "亚马孙盆地",
      nameEn: "Amazon Basin",
      kind: "river",
      type: "河流盆地",
      location: "巴西 / 秘鲁 / 哥伦比亚",
      areaKm2: 7000000,
      elevationM: 100,
      rivers: "亚马孙河及其支流",
      labelLat: -3.5,
      labelLon: -62,
      geometry: {
        type: "Polygon",
        coordinates: [
          [
            [-73, -10],
            [-70, 2],
            [-62, 5],
            [-52, 2],
            [-48, -4],
            [-54, -12],
            [-64, -15],
            [-73, -10],
          ],
        ],
      },
      description: "世界面积最大的河流盆地。",
      imageQuery: "亚马孙盆地",
    },
    {
      id: "B20",
      name: "塔里木盆地",
      nameEn: "Tarim Basin",
      kind: "structural",
      type: "构造盆地",
      location: "中国 · 新疆",
      areaKm2: 1020000,
      elevationM: 1000,
      rivers: "塔里木河",
      labelLat: 39,
      labelLon: 82,
      geometry: {
        type: "Polygon",
        coordinates: [
          [
            [73, 42],
            [79, 43],
            [86, 42],
            [90, 39],
            [88, 36],
            [81, 35],
            [75, 37],
            [73, 42],
          ],
        ],
      },
      description: "中国最大的内陆盆地。",
      imageQuery: "塔里木盆地",
    },
  ],
};

const desertData = {
  title: "世界主要沙漠",
  count: 2,
  items: [
    {
      id: "D01",
      name: "撒哈拉沙漠",
      nameEn: "Sahara",
      kind: "hot",
      type: "热沙漠",
      location: "北非",
      areaKm2: 9200000,
      rainfallMm: 25,
      labelLat: 23,
      labelLon: 10,
      geometry: {
        type: "Polygon",
        coordinates: [
          [
            [-17, 27],
            [-5, 31],
            [10, 34],
            [25, 34],
            [35, 31],
            [35, 24],
            [30, 18],
            [20, 15],
            [10, 15],
            [0, 18],
            [-10, 20],
            [-17, 27],
          ],
        ],
      },
      description: "世界最大的热沙漠。",
      imageQuery: "撒哈拉沙漠",
    },
    {
      id: "D04",
      name: "戈壁沙漠",
      nameEn: "Gobi Desert",
      kind: "cold",
      type: "冷沙漠",
      location: "中国 / 蒙古",
      areaKm2: 1295000,
      rainfallMm: 100,
      labelLat: 42,
      labelLon: 103,
      geometry: {
        type: "Polygon",
        coordinates: [
          [
            [88, 45],
            [98, 47],
            [108, 46],
            [115, 43],
            [112, 39],
            [103, 38],
            [95, 40],
            [88, 42],
            [88, 45],
          ],
        ],
      },
      description: "亚洲最大的冷沙漠。",
      imageQuery: "戈壁沙漠",
    },
  ],
};

const rainforestData = {
  title: "世界主要雨林",
  count: 2,
  items: [
    {
      id: "R01",
      name: "亚马孙雨林",
      nameEn: "Amazon Rainforest",
      type: "热带雨林",
      location: "巴西 / 秘鲁",
      areaKm2: 5500000,
      climate: "热带雨林气候",
      labelLat: -4,
      labelLon: -62,
      geometry: {
        type: "Polygon",
        coordinates: [
          [
            [-73, -10],
            [-70, 2],
            [-50, 0],
            [-55, -14],
            [-73, -10],
          ],
        ],
      },
      description: "世界最大的热带雨林。",
      imageQuery: "亚马孙雨林",
    },
    {
      id: "R12",
      name: "太平洋西北温带雨林",
      nameEn: "Pacific Northwest Temperate Rainforest",
      type: "温带雨林",
      location: "美国 / 加拿大",
      areaKm2: 100000,
      climate: "温带海洋性气候",
      labelLat: 49,
      labelLon: -127,
      geometry: {
        type: "Polygon",
        coordinates: [
          [
            [-135, 58],
            [-128, 58],
            [-122, 48],
            [-124, 42],
            [-135, 58],
          ],
        ],
      },
      description: "北美太平洋沿岸的温带雨林。",
      imageQuery: "太平洋西北温带雨林",
    },
  ],
};

const grasslandData = {
  title: "世界主要草原",
  count: 2,
  items: [
    {
      id: "G01",
      name: "欧亚草原",
      nameEn: "Eurasian Steppe",
      type: "温带草原",
      location: "俄罗斯 / 哈萨克斯坦 / 蒙古",
      areaKm2: 8000000,
      climate: "温带大陆性气候",
      labelLat: 50,
      labelLon: 75,
      geometry: {
        type: "Polygon",
        coordinates: [
          [
            [25, 55],
            [80, 55],
            [120, 45],
            [75, 45],
            [25, 55],
          ],
        ],
      },
      description: "横贯欧亚大陆的草原带。",
      imageQuery: "欧亚草原",
    },
    {
      id: "G02",
      name: "北美大草原",
      nameEn: "North American Prairie",
      type: "温带草原",
      location: "美国 / 加拿大",
      areaKm2: 1500000,
      climate: "温带大陆性气候",
      labelLat: 42,
      labelLon: -98,
      geometry: {
        type: "Polygon",
        coordinates: [
          [
            [-105, 52],
            [-95, 52],
            [-90, 35],
            [-100, 32],
            [-105, 52],
          ],
        ],
      },
      description: "北美中部的草原。",
      imageQuery: "北美大草原",
    },
  ],
};

const permafrostData = {
  title: "世界主要冻土",
  count: 2,
  items: [
    {
      id: "P01",
      name: "西伯利亚连续冻土",
      nameEn: "Siberian Continuous Permafrost",
      type: "连续冻土",
      location: "俄罗斯 · 西伯利亚",
      areaKm2: 5000000,
      meanTempC: -8,
      labelLat: 68,
      labelLon: 110,
      geometry: {
        type: "Polygon",
        coordinates: [
          [
            [60, 70],
            [100, 75],
            [140, 72],
            [120, 60],
            [60, 70],
          ],
        ],
      },
      description: "北半球面积最大的连续冻土区。",
      imageQuery: "西伯利亚连续冻土",
    },
    {
      id: "P05",
      name: "青藏高原冻土",
      nameEn: "Tibetan Plateau Permafrost",
      type: "高海拔冻土",
      location: "中国 · 西藏 / 青海",
      areaKm2: 1500000,
      meanTempC: -2,
      labelLat: 34,
      labelLon: 90,
      geometry: {
        type: "Polygon",
        coordinates: [
          [
            [75, 38],
            [90, 39],
            [102, 37],
            [90, 30],
            [75, 38],
          ],
        ],
      },
      description: "中低纬度面积最大的高海拔冻土区。",
      imageQuery: "青藏高原冻土",
    },
  ],
};

win.fetch = async (url, options = {}) => {
  calls.push(url);
  win.lastFetchOptions = options;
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
  else if (url.includes("/api/v1/bookmarks/bulk-delete")) data = { deleted: 3 };
  else if (url.includes("/api/v1/bookmarks"))
    data = {
      bookmarks: [
        {
          id: 1,
          lat: 30,
          lon: 120,
          zoom: 10,
          title: "西湖",
          note: "断桥残雪",
          created_at: "2026-01-01T00:00:00+00:00",
        },
        {
          id: 2,
          lat: 30.13,
          lon: 118.17,
          zoom: 11,
          title: "黄山",
          note: "云海",
          created_at: "2026-01-03T00:00:00+00:00",
        },
        {
          id: 3,
          lat: 31.24,
          lon: 121.49,
          zoom: 12,
          title: "外滩",
          note: "夜景",
          created_at: "2026-01-02T00:00:00+00:00",
        },
      ],
      count: 3,
    };
  else if (url.includes("/api/v1/visits")) data = { visits: [], count: 0 };
  else if (url.includes("/api/v1/prefetch"))
    data = { enabled: true, queued: 2, job: { id: 1, status: "running" } };
  else if (url.includes("/api/v1/stats"))
    data = {
      uptime_seconds: 12,
      tiles: {
        hits: 2,
        misses: 1,
        hit_rate: 0.667,
        hot_avg_ms: 2.1,
        upstream_avg_ms: 120,
        prefetch_ok: 4,
      },
    };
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
  else if (url.includes("/static/data/volcanoes.json")) data = volcanoData;
  else if (url.includes("/static/data/lakes.json")) data = lakeData;
  else if (url.includes("/static/data/mountains.json")) data = mountainData;
  else if (url.includes("/static/data/basins.json")) data = basinData;
  else if (url.includes("/static/data/deserts.json")) data = desertData;
  else if (url.includes("/static/data/rainforests.json")) data = rainforestData;
  else if (url.includes("/static/data/grasslands.json")) data = grasslandData;
  else if (url.includes("/static/data/permafrost.json")) data = permafrostData;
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
  filename = path.resolve(filename.split("?")[0]);
  if (modules.has(filename)) return modules.get(filename);
  let code = fs.readFileSync(filename, "utf8");
  if (filename.endsWith("/app.js"))
    code +=
      "\nglobalThis.testHooks={state,handleMapClick,selectSearchResult,handleMoveEnd,setUnits,formatCoords,openWonder,openWonderById,openRiver,openVolcano};";
  const mod = new vm.SourceTextModule(code, { context, identifier: filename });
  modules.set(filename, mod);
  await mod.link((specifier, parent) =>
    load(path.resolve(path.dirname(parent.identifier), specifier.split("?")[0]))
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

  // ---- 自然地理特征：河流 ----
  assert.equal(state.rivers, false);
  const natureButton = win.document.getElementById("nature-btn");
  const naturePanel = win.document.getElementById("nature-panel");
  await click("#nature-btn");
  assert.ok(!naturePanel.classList.contains("hidden"));
  assert.equal(natureButton.getAttribute("aria-expanded"), "true");

  const natureRiverToggle = win.document.getElementById("nature-rivers-toggle");
  natureRiverToggle.checked = true;
  natureRiverToggle.dispatchEvent(new win.Event("change", { bubbles: true }));
  await wait(30);
  assert.equal(state.rivers, true);
  assert.equal(state.map.riversVisible, true);
  assert.ok(state.map.map.getLayer("river-hit"));
  assert.equal(win.document.getElementById("rivers-toggle").checked, true);
  assert.equal(natureRiverToggle.checked, true);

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

  const layerRiverToggle = win.document.getElementById("rivers-toggle");
  layerRiverToggle.checked = false;
  layerRiverToggle.dispatchEvent(new win.Event("change", { bubbles: true }));
  await flush();
  assert.equal(state.rivers, false);
  assert.equal(natureRiverToggle.checked, false);
  assert.equal(natureButton.classList.contains("active"), false);

  // ---- 自然地理特征：火山 ----
  const natureVolcanoToggle = win.document.getElementById("nature-volcanoes-toggle");
  natureVolcanoToggle.checked = true;
  natureVolcanoToggle.dispatchEvent(new win.Event("change", { bubbles: true }));
  await wait(40);
  assert.equal(state.volcanoesVisible, true);
  assert.equal(state.volcanoes.length, 2);
  assert.ok(state.map.map.getSource("volcanoes"));
  assert.ok(state.map.map.getLayer("volcanoes-points"));
  assert.equal(state.map.map.getLayoutProperty("volcanoes-points", "visibility"), "visible");
  assert.equal(win.document.getElementById("volcanoes-toggle").checked, true);
  assert.ok(natureButton.classList.contains("active"));
  assert.ok(win.location.search.includes("volcanoes=1"), "share link includes volcanoes");
  assert.ok(
    [...win.document.querySelectorAll("[data-volcano-count]")].every((el) =>
      el.textContent.includes("2 座")
    )
  );

  const originalQuery = state.map.map.queryRenderedFeatures;
  state.map.map.queryRenderedFeatures = (point, options = {}) => {
    if ((options.layers || []).some((id) => id.startsWith("volcanoes"))) {
      return [
        {
          type: "Feature",
          properties: { id: "V01" },
          geometry: { type: "Point", coordinates: [138.7274, 35.3606] },
        },
      ];
    }
    return [];
  };
  for (const handler of state.map.map.events.click || []) {
    handler({ point: { x: 1, y: 1 }, lngLat: { lat: 35.3606, lng: 138.7274 } });
  }
  state.map.map.queryRenderedFeatures = originalQuery;
  await wait(30);
  assert.equal(win.document.getElementById("wonder-title").textContent, "富士山");
  assert.equal(win.document.getElementById("wonder-badge").textContent, "火山");
  assert.equal(win.document.getElementById("wonder-kicker").textContent, "世界火山");
  const volcanoFacts = [...win.document.querySelectorAll("#wonder-facts .wonder-fact")];
  assert.ok(volcanoFacts.some((el) => el.textContent.includes("3,776")));
  assert.ok(volcanoFacts.some((el) => el.textContent.includes("1707 年")));
  await click("#wonder-close");

  natureVolcanoToggle.checked = false;
  natureVolcanoToggle.dispatchEvent(new win.Event("change", { bubbles: true }));
  await flush();
  assert.equal(state.volcanoesVisible, false);
  assert.equal(state.map.map.getLayoutProperty("volcanoes-points", "visibility"), "none");
  assert.equal(natureButton.classList.contains("active"), false);
  assert.ok(!win.location.search.includes("volcanoes=1"));

  // ---- 自然地理特征：湖泊 ----
  const lakeToggle = win.document.getElementById("nature-lakes-toggle");
  lakeToggle.checked = true;
  lakeToggle.dispatchEvent(new win.Event("change", { bubbles: true }));
  await wait(40);
  assert.equal(state.lakesVisible, true);
  assert.equal(state.lakes.length, 2);
  assert.ok(state.map.map.getSource("lakes"));
  assert.ok(state.map.map.getLayer("lakes-points"));
  assert.equal(state.map.map.getLayoutProperty("lakes-points", "visibility"), "visible");
  assert.ok(
    [...win.document.querySelectorAll("[data-lake-count]")].every((el) =>
      el.textContent.includes("2 个")
    )
  );
  assert.ok(natureButton.classList.contains("active"));

  const lakeQuery = state.map.map.queryRenderedFeatures;
  state.map.map.queryRenderedFeatures = (point, options = {}) => {
    if ((options.layers || []).some((id) => id.startsWith("lakes"))) {
      return [
        {
          type: "Feature",
          properties: { id: "L01" },
          geometry: { type: "Point", coordinates: [51.0, 41.5] },
        },
      ];
    }
    return [];
  };
  for (const handler of state.map.map.events.click || []) {
    handler({ point: { x: 1, y: 1 }, lngLat: { lat: 41.5, lng: 51.0 } });
  }
  state.map.map.queryRenderedFeatures = lakeQuery;
  await wait(30);
  assert.equal(win.document.getElementById("wonder-title").textContent, "里海");
  assert.equal(win.document.getElementById("wonder-badge").textContent, "湖泊");
  assert.equal(win.document.getElementById("wonder-kicker").textContent, "世界湖泊");
  const lakeFacts = [...win.document.querySelectorAll("#wonder-facts .wonder-fact")];
  assert.ok(lakeFacts.some((el) => el.textContent.includes("371,000 km²")));
  assert.ok(lakeFacts.some((el) => el.textContent.includes("1,025 m")));
  await click("#wonder-close");

  lakeToggle.checked = false;
  lakeToggle.dispatchEvent(new win.Event("change", { bubbles: true }));
  await flush();
  assert.equal(state.lakesVisible, false);
  assert.equal(state.map.map.getLayoutProperty("lakes-points", "visibility"), "none");
  assert.ok(!win.location.search.includes("lakes=1"));

  // ---- 自然地理特征：山峰与山脉 ----
  const mountainToggle = win.document.getElementById("nature-mountains-toggle");
  mountainToggle.checked = true;
  mountainToggle.dispatchEvent(new win.Event("change", { bubbles: true }));
  await wait(40);
  assert.equal(state.mountainsVisible, true);
  assert.equal(state.mountains.length, 2);
  assert.ok(state.map.map.getSource("mountains"));
  assert.ok(state.map.map.getLayer("mountains-points"));
  assert.equal(state.map.map.getLayoutProperty("mountains-points", "visibility"), "visible");
  assert.ok(
    [...win.document.querySelectorAll("[data-mountain-count]")].every((el) =>
      el.textContent.includes("2 个")
    )
  );
  assert.ok(natureButton.classList.contains("active"));

  const mountainQuery = state.map.map.queryRenderedFeatures;
  state.map.map.queryRenderedFeatures = (point, options = {}) => {
    if ((options.layers || []).some((id) => id.startsWith("mountains"))) {
      return [
        {
          type: "Feature",
          properties: { id: "M077" },
          geometry: { type: "Point", coordinates: [86.0, 28.0] },
        },
      ];
    }
    return [];
  };
  for (const handler of state.map.map.events.click || []) {
    handler({ point: { x: 1, y: 1 }, lngLat: { lat: 28.0, lng: 86.0 } });
  }
  state.map.map.queryRenderedFeatures = mountainQuery;
  await wait(30);
  assert.equal(win.document.getElementById("wonder-title").textContent, "喜马拉雅山脉");
  assert.equal(win.document.getElementById("wonder-badge").textContent, "山脉");
  assert.equal(win.document.getElementById("wonder-kicker").textContent, "世界山峰与山脉");
  const mountainFacts = [...win.document.querySelectorAll("#wonder-facts .wonder-fact")];
  assert.ok(mountainFacts.some((el) => el.textContent.includes("珠穆朗玛峰")));
  assert.ok(mountainFacts.some((el) => el.textContent.includes("8,849 m")));
  await click("#wonder-close");

  mountainToggle.checked = false;
  mountainToggle.dispatchEvent(new win.Event("change", { bubbles: true }));
  await flush();
  assert.equal(state.mountainsVisible, false);
  assert.equal(state.map.map.getLayoutProperty("mountains-points", "visibility"), "none");
  assert.ok(!win.location.search.includes("mountains=1"));

  // ---- 自然地理特征：盆地 ----
  const basinToggle = win.document.getElementById("nature-basins-toggle");
  basinToggle.checked = true;
  basinToggle.dispatchEvent(new win.Event("change", { bubbles: true }));
  await wait(40);
  assert.equal(state.areas.basins.visible, true);
  assert.equal(state.areas.basins.items.length, 2);
  assert.ok(state.map.map.getSource("basins"));
  assert.ok(state.map.map.getLayer("basins-fill"));
  assert.ok(state.map.map.getLayer("basins-labels"));
  assert.equal(state.map.map.getLayoutProperty("basins-fill", "visibility"), "visible");
  assert.ok(
    [...win.document.querySelectorAll("[data-basin-count]")].every((el) =>
      el.textContent.includes("2 个")
    )
  );
  assert.ok(natureButton.classList.contains("active"));

  const basinQuery = state.map.map.queryRenderedFeatures;
  state.map.map.queryRenderedFeatures = (point, options = {}) => {
    if ((options.layers || []).some((id) => id.startsWith("basins"))) {
      return [
        {
          type: "Feature",
          properties: { id: "B01" },
          geometry: { type: "Polygon", coordinates: [] },
        },
      ];
    }
    return [];
  };
  for (const handler of state.map.map.events.click || []) {
    handler({ point: { x: 1, y: 1 }, lngLat: { lat: -3.5, lng: -62 } });
  }
  state.map.map.queryRenderedFeatures = basinQuery;
  await wait(30);
  assert.equal(win.document.getElementById("wonder-title").textContent, "亚马孙盆地");
  assert.equal(win.document.getElementById("wonder-badge").textContent, "盆地");
  assert.equal(win.document.getElementById("wonder-kicker").textContent, "世界盆地");
  const basinFacts = [...win.document.querySelectorAll("#wonder-facts .wonder-fact")];
  assert.ok(basinFacts.some((el) => el.textContent.includes("7,000,000 km²")));
  assert.ok(basinFacts.some((el) => el.textContent.includes("100 m")));
  await click("#wonder-close");

  basinToggle.checked = false;
  basinToggle.dispatchEvent(new win.Event("change", { bubbles: true }));
  await flush();
  assert.equal(state.areas.basins.visible, false);
  assert.equal(state.map.map.getLayoutProperty("basins-fill", "visibility"), "none");
  assert.ok(!win.location.search.includes("basins=1"));

  // ---- 自然地理特征：沙漠 ----
  const desertToggle = win.document.getElementById("nature-deserts-toggle");
  desertToggle.checked = true;
  desertToggle.dispatchEvent(new win.Event("change", { bubbles: true }));
  await wait(40);
  assert.equal(state.areas.deserts.visible, true);
  assert.equal(state.areas.deserts.items.length, 2);
  assert.ok(state.map.map.getSource("deserts"));
  assert.ok(state.map.map.getLayer("deserts-fill"));
  assert.equal(state.map.map.getLayoutProperty("deserts-fill", "visibility"), "visible");
  assert.ok(
    [...win.document.querySelectorAll("[data-desert-count]")].every((el) =>
      el.textContent.includes("2 个")
    )
  );
  assert.ok(natureButton.classList.contains("active"));

  const desertQuery = state.map.map.queryRenderedFeatures;
  state.map.map.queryRenderedFeatures = (point, options = {}) => {
    if ((options.layers || []).some((id) => id.startsWith("deserts"))) {
      return [
        {
          type: "Feature",
          properties: { id: "D01" },
          geometry: { type: "Polygon", coordinates: [] },
        },
      ];
    }
    return [];
  };
  for (const handler of state.map.map.events.click || []) {
    handler({ point: { x: 1, y: 1 }, lngLat: { lat: 23, lng: 10 } });
  }
  state.map.map.queryRenderedFeatures = desertQuery;
  await wait(30);
  assert.equal(win.document.getElementById("wonder-title").textContent, "撒哈拉沙漠");
  assert.equal(win.document.getElementById("wonder-badge").textContent, "沙漠");
  assert.equal(win.document.getElementById("wonder-kicker").textContent, "世界沙漠");
  const desertFacts = [...win.document.querySelectorAll("#wonder-facts .wonder-fact")];
  assert.ok(desertFacts.some((el) => el.textContent.includes("9,200,000 km²")));
  assert.ok(desertFacts.some((el) => el.textContent.includes("25 mm")));
  await click("#wonder-close");

  desertToggle.checked = false;
  desertToggle.dispatchEvent(new win.Event("change", { bubbles: true }));
  await flush();
  assert.equal(state.areas.deserts.visible, false);
  assert.equal(state.map.map.getLayoutProperty("deserts-fill", "visibility"), "none");
  assert.ok(!win.location.search.includes("deserts=1"));

  // ---- 自然地理特征：雨林 / 草原 / 冻土 ----
  const areaCases = [
    {
      id: "rainforests",
      itemId: "R01",
      title: "亚马孙雨林",
      badge: "雨林",
      kicker: "世界雨林",
      fact: "5,500,000 km²",
      countAttr: "data-rainforest-count",
    },
    {
      id: "grasslands",
      itemId: "G01",
      title: "欧亚草原",
      badge: "草原",
      kicker: "世界草原",
      fact: "8,000,000 km²",
      countAttr: "data-grassland-count",
    },
    {
      id: "permafrost",
      itemId: "P01",
      title: "西伯利亚连续冻土",
      badge: "冻土",
      kicker: "世界冻土",
      fact: "5,000,000 km²",
      countAttr: "data-permafrost-count",
    },
  ];
  for (const item of areaCases) {
    const toggle = win.document.getElementById(`nature-${item.id}-toggle`);
    toggle.checked = true;
    toggle.dispatchEvent(new win.Event("change", { bubbles: true }));
    await wait(40);
    assert.equal(state.areas[item.id].visible, true);
    assert.equal(state.areas[item.id].items.length, 2);
    assert.ok(state.map.map.getSource(item.id));
    assert.ok(state.map.map.getLayer(`${item.id}-fill`));
    assert.equal(state.map.map.getLayoutProperty(`${item.id}-fill`, "visibility"), "visible");
    assert.ok(
      [...win.document.querySelectorAll(`[${item.countAttr}]`)].every((el) =>
        el.textContent.includes("2 个")
      )
    );

    const original = state.map.map.queryRenderedFeatures;
    state.map.map.queryRenderedFeatures = (point, options = {}) => {
      if ((options.layers || []).some((id) => id.startsWith(item.id))) {
        return [
          {
            type: "Feature",
            properties: { id: item.itemId },
            geometry: { type: "Polygon", coordinates: [] },
          },
        ];
      }
      return [];
    };
    for (const handler of state.map.map.events.click || []) {
      handler({ point: { x: 1, y: 1 }, lngLat: { lat: 0, lng: 0 } });
    }
    state.map.map.queryRenderedFeatures = original;
    await wait(30);
    assert.equal(win.document.getElementById("wonder-title").textContent, item.title);
    assert.equal(win.document.getElementById("wonder-badge").textContent, item.badge);
    assert.equal(win.document.getElementById("wonder-kicker").textContent, item.kicker);
    assert.ok(
      [...win.document.querySelectorAll("#wonder-facts .wonder-fact")].some((el) =>
        el.textContent.includes(item.fact)
      )
    );
    await click("#wonder-close");

    toggle.checked = false;
    toggle.dispatchEvent(new win.Event("change", { bubbles: true }));
    await flush();
    assert.equal(state.areas[item.id].visible, false);
    assert.equal(state.map.map.getLayoutProperty(`${item.id}-fill`, "visibility"), "none");
    assert.ok(!win.location.search.includes(`${item.id}=1`));
  }

  await click("#nature-close");
  assert.ok(naturePanel.classList.contains("hidden"));
  assert.equal(natureButton.getAttribute("aria-expanded"), "false");

  // 打开其他面板时自然地理面板应收起。
  await click("#nature-btn");
  await click("#layers-btn");
  assert.ok(naturePanel.classList.contains("hidden"));
  await click("#close-layers");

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
  const bookmarkRows = () => win.document.querySelectorAll("#bm-list .bm-row");
  assert.equal(bookmarkRows().length, 3);
  assert.equal(bookmarkRows()[0].dataset.id, "2", "newest bookmark first");

  const bmSearch = win.document.getElementById("bm-search");
  bmSearch.value = "云海";
  bmSearch.dispatchEvent(new win.Event("input", { bubbles: true }));
  await flush();
  assert.equal(bookmarkRows().length, 1);
  assert.ok(bookmarkRows()[0].textContent.includes("黄山"));
  bmSearch.value = "";
  bmSearch.dispatchEvent(new win.Event("input", { bubbles: true }));
  await flush();
  assert.equal(bookmarkRows().length, 3);

  const bmSort = win.document.getElementById("bm-sort");
  bmSort.value = "old";
  bmSort.dispatchEvent(new win.Event("change", { bubbles: true }));
  await flush();
  assert.equal(bookmarkRows()[0].dataset.id, "1", "oldest bookmark first");
  bmSort.value = "new";
  bmSort.dispatchEvent(new win.Event("change", { bubbles: true }));
  await flush();

  Object.defineProperty(win, "confirm", { value: () => true, configurable: true });
  const selectAll = win.document.getElementById("bm-select-all");
  selectAll.checked = true;
  selectAll.dispatchEvent(new win.Event("change", { bubbles: true }));
  await flush();
  const deleteSelected = win.document.getElementById("bm-delete-selected");
  assert.equal(deleteSelected.disabled, false);
  assert.ok(deleteSelected.textContent.includes("3"));
  await click("#bm-delete-selected");
  await wait(30);
  await flush();
  assert.ok(calls.includes("/api/v1/bookmarks/bulk-delete"), "bulk delete endpoint called");
  assert.ok(win.document.getElementById("toast").textContent.includes("已删除"));
  assert.equal(selectAll.checked, false);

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
  assert.ok(
    win.document.getElementById("perf-info").textContent.includes("热瓦片"),
    "settings shows tile performance"
  );

  // ---- 视口预取 ----
  const prefetchToggle = win.document.getElementById("prefetch-toggle");
  assert.ok(prefetchToggle, "prefetch toggle exists");
  assert.equal(prefetchToggle.checked, true);
  state.prefetch.schedule(state.map.map.getBounds(), 5);
  await wait(800);
  assert.ok(calls.includes("/api/v1/prefetch"), "viewport prefetch posted after debounce");
  assert.equal(win.lastFetchOptions.method, "POST");
  prefetchToggle.checked = false;
  prefetchToggle.dispatchEvent(new win.Event("change", { bubbles: true }));
  await flush();
  assert.equal(state.prefetchEnabled, false);
  assert.equal(state.prefetch.enabled, false);
  prefetchToggle.checked = true;
  prefetchToggle.dispatchEvent(new win.Event("change", { bubbles: true }));
  await flush();
  assert.equal(state.prefetch.enabled, true);

  // ---- 高德 3D ----
  const amapModule = await load(path.join(root, "woyou/static/js/amap.js"));
  const { wgs84ToGcj02 } = amapModule.namespace;
  const [gcjLng, gcjLat] = wgs84ToGcj02(116.3974, 39.9093);
  assert.ok(Math.abs(gcjLng - 116.4044) < 0.002);
  assert.ok(Math.abs(gcjLat - 39.9109) < 0.002);
  assert.equal(wgs84ToGcj02(-74, 40.7).join(","), "-74,40.7");

  const amapKey = win.document.getElementById("amap-key");
  const amapSecurity = win.document.getElementById("amap-security");
  assert.ok(amapKey && amapSecurity, "AMap credential inputs exist");
  amapKey.value = "";
  amapSecurity.value = "";
  await click("#amap-open");
  await flush();
  assert.ok(win.document.getElementById("toast").textContent.includes("Key"));
  assert.ok(win.document.getElementById("amap-view").classList.contains("hidden"));

  amapKey.value = "test-web-js-key";
  amapKey.dispatchEvent(new win.Event("input", { bubbles: true }));
  amapSecurity.value = "test-security-code";
  amapSecurity.dispatchEvent(new win.Event("input", { bubbles: true }));
  assert.equal(win.localStorage.getItem("woyou.amapKey"), '"test-web-js-key"');
  assert.equal(win.localStorage.getItem("woyou.amapSecurity"), '"test-security-code"');
  await click("#amap-open");
  await wait(30);
  assert.ok(!win.document.getElementById("amap-view").classList.contains("hidden"));
  assert.ok(win.document.body.classList.contains("amap-mode"));
  assert.equal(win.amapOptions.viewMode, "3D");
  assert.ok(Array.isArray(win.amapOptions.center) && win.amapOptions.center.length === 2);
  assert.equal(win.localStorage.getItem("woyou.amapKey"), '"test-web-js-key"');
  assert.ok(win.document.getElementById("amap-status").textContent.includes("3D"));

  state.map.jumpTo(35, 139, 8);
  await click("#amap-sync");
  await flush();
  assert.ok(Math.abs(win.amapMap.center[0] - 139) < 0.2);
  assert.notEqual(win.amapMap.center[0], win.amapOptions.center[0]);
  await click("#amap-close");
  assert.ok(win.document.getElementById("amap-view").classList.contains("hidden"));
  assert.ok(!win.document.body.classList.contains("amap-mode"));
  assert.equal(win.amapMap.destroyed, true);

  // 左侧工具栏独立入口，排在“地形”之后。
  const amapButton = win.document.getElementById("amap-btn");
  assert.ok(amapButton, "AMap toolbar button exists");
  assert.equal(
    win.document.getElementById("terrain-btn").nextElementSibling.id,
    "amap-btn",
    "AMap button follows terrain button"
  );
  await click("#amap-btn");
  await wait(30);
  assert.ok(!win.document.getElementById("amap-view").classList.contains("hidden"));
  await click("#amap-close");

  // 清除已保存的 Key，并确认 localStorage 与输入框都清空。
  await click("#settings-btn");
  await click("#amap-clear");
  await flush();
  assert.equal(win.localStorage.getItem("woyou.amapKey"), null);
  assert.equal(win.localStorage.getItem("woyou.amapSecurity"), null);
  assert.equal(win.document.getElementById("amap-key").value, "");
  assert.equal(win.document.getElementById("amap-security").value, "");
  assert.ok(win.document.getElementById("toast").textContent.includes("清除"));
  await click("#settings-close");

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
    "Frontend interactions passed: layers/weather/radar, nature panel with rivers/volcanoes/lakes/mountains/basins/deserts/rainforests/grasslands/permafrost, AMap 3D settings/lifecycle/coordinate conversion/toolbar/clear, detail cards, place panel/city, share link, bookmarks search/bulk, viewport prefetch, annual timeline, compare, cache, measure, terrain, export, random teleport, world wonders."
  );
  dom.window.close();
})().catch((error) => {
  console.error(error);
  dom.window.close();
  process.exitCode = 1;
});
