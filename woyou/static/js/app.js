// 修改前端模块时同步更新这里和下面 import 的 ?v=，避免新旧模块混用。
import { WoyouMap } from "./map.js?v=1.0.0";
import { WeatherOverlays } from "./overlays.js?v=1.0.0";
import { BookmarksPanel } from "./bookmarks.js?v=1.0.0";
import { CompareView } from "./compare.js?v=1.0.0";
import { HealthPanel } from "./health.js?v=1.0.0";
import { MeasureTool } from "./measure.js?v=1.0.0";
import { YearTimeline } from "./imagery.js?v=1.0.0";
import { PrefetchScheduler } from "./prefetch.js?v=1.0.0";
import { AREA_IDS, AREA_LAYERS } from "./areas.js?v=1.0.0";
import { AmapView } from "./amap.js?v=1.0.0";

const bootAt = performance.now();

const $ = (id) => document.getElementById(id);
const $$ = (selector, root = document) => [...root.querySelectorAll(selector)];

const store = {
  get(key, fallback) {
    try {
      const raw = localStorage.getItem(`woyou.${key}`);
      return raw === null ? fallback : JSON.parse(raw);
    } catch {
      return fallback;
    }
  },
  set(key, value) {
    try {
      localStorage.setItem(`woyou.${key}`, JSON.stringify(value));
    } catch {
      /* 忽略隐私模式下的写入失败 */
    }
  },
  remove(key) {
    try {
      localStorage.removeItem(`woyou.${key}`);
    } catch {
      /* 忽略隐私模式下的删除失败 */
    }
  },
};

const GLYPHS = {
  streets: "街",
  satellite: "卫",
  terrain: "形",
  cloudless: "云",
  clouds: "云",
  radar: "雷",
  temp: "温",
  wind: "风",
  air: "气",
  street: "景",
  default: "图",
};

const state = {
  config: null,
  sources: [],
  base: store.get("base", null),
  composite: store.get("composite", false),
  baseExtras: new Set(store.get("baseExtras", []) || []),
  compositeOpacity: store.get("compositeOpacity", 0.55),
  units: store.get("units", "metric"),
  theme: store.get("theme", "light"),
  labels: store.get("labels", true),
  weatherInspect: false,
  opacity: store.get("opacity", 0.6),
  speed: store.get("speed", "normal"),
  map: null,
  weather: null,
  weatherLabel: "",
  selected: null,
  weatherActive: new Set(),
  envActive: new Set(),
  overlays: null,
  streetview: false,
  svImages: [],
  svIndex: 0,
  svTimer: null,
  svGuard: 0,
  svAutoOpened: false,
  svFailed: new Set(),
  svProvider: store.get("svProvider", "kartaview"),
  svProviders: ["kartaview"],
  svViewer: null,
  requestId: 0,
  pendingTarget: null,
  recordVisits: store.get("recordVisits", true),
  terrain: store.get("terrain", false),
  hillshade: store.get("hillshade", false),
  elevation: store.get("elevation", false),
  elevationOpacity: store.get("elevationOpacity", 0.65),
  terrainExag: store.get("terrainExag", 1.3),
  coordFormat: store.get("coordFormat", "dd"),
  randomMode: store.get("randomMode", "land"),
  wonders: [],
  wondersVisible: store.get("wonders", true),
  rivers: store.get("rivers", false),
  riverDetails: {},
  riversVisible: false,
  riversLoaded: false,
  riversLoading: null,
  riversRequest: 0,
  volcanoes: [],
  volcanoesVisible: store.get("volcanoes", false),
  volcanoesLoaded: false,
  volcanoesLoading: null,
  volcanoesRequest: 0,
  volcanoError: "",
  lakes: [],
  lakesVisible: store.get("lakes", false),
  lakesLoaded: false,
  lakesLoading: null,
  lakesRequest: 0,
  lakeError: "",
  mountains: [],
  mountainsVisible: store.get("mountains", false),
  mountainsLoaded: false,
  mountainsLoading: null,
  mountainsRequest: 0,
  mountainError: "",
  areas: {},
  amap: null,
  wonderId: null,
  wonderRequestId: 0,
  measure: null,
  exportJob: null,
  exportTimer: null,
  exportBbox: null,
  prefetch: null,
  prefetchEnabled: store.get("prefetch", true),
  prefetchAvailable: true,
  perf: {},
  urlReady: false,
  shareTimer: null,
  compare: null,
  compareRight: new URLSearchParams(window.location.search).get("compare") || "",
  comparePending: new URLSearchParams(window.location.search).get("compare") || "",
  bookmarks: null,
  healthPanel: null,
  yearTimeline: null,
  radar: {
    enabled: false,
    meta: null,
    frames: [],
    host: "",
    index: 0,
    playing: false,
    timer: null,
  },
};

/* ------------------------------------------------------------------ */
/* 图标                                                                */
/* ------------------------------------------------------------------ */
for (const id of AREA_IDS) {
  state.areas[id] = {
    items: [],
    visible: store.get(id, false),
    loaded: false,
    loading: null,
    request: 0,
    error: "",
  };
}

const COLORS = {
  sun: "#f6a821",
  cloud: "#f3f8ff",
  cloudStroke: "#94a3b6",
  rain: "#2f80ed",
  snow: "#7fb6e8",
  bolt: "#f2b01e",
};

const CLOUD_PATH = "M18 47h26a9 9 0 0 0 0-18 13 13 0 0 0-24-2 9 9 0 0 0-2 20Z";

function cloud(fill = COLORS.cloud) {
  return `<path d="${CLOUD_PATH}" fill="${fill}" stroke="${COLORS.cloudStroke}" stroke-width="2"/>`;
}

function sun(cx = 24, cy = 24, r = 9) {
  const rays = [
    [cx, cy - r - 5, cx, cy - r - 10],
    [cx, cy + r + 5, cx, cy + r + 10],
    [cx - r - 5, cy, cx - r - 10, cy],
    [cx + r + 5, cy, cx + r + 10, cy],
    [cx - 8, cy - 8, cx - 12, cy - 12],
    [cx + 8, cy + 8, cx + 12, cy + 12],
    [cx + 8, cy - 8, cx + 12, cy - 12],
    [cx - 8, cy + 8, cx - 12, cy + 12],
  ]
    .map(
      ([x1, y1, x2, y2]) =>
        `<path d="M${x1} ${y1}L${x2} ${y2}" stroke="${COLORS.sun}" stroke-width="2.4" stroke-linecap="round"/>`
    )
    .join("");
  return `<g><circle cx="${cx}" cy="${cy}" r="${r}" fill="${COLORS.sun}"/>${rays}</g>`;
}

function moon() {
  return `<g><path d="M40 34a14 14 0 1 1-12-20 11 11 0 0 0 12 20Z" fill="#d5e1f0" stroke="#94a3b6" stroke-width="2"/><circle cx="43" cy="15" r="1.6" fill="#c3d2e5"/><circle cx="50" cy="22" r="1.1" fill="#c3d2e5"/></g>`;
}

function rainDrops(count = 3, color = COLORS.rain) {
  const xs = [24, 32, 40, 28, 36];
  return Array.from({ length: count })
    .map(
      (_, i) =>
        `<path d="M${xs[i]} 50c0 0-3 4.2-3 6.2a3 3 0 0 0 6 0c0-2-3-6.2-3-6.2Z" fill="${color}"/>`
    )
    .join("");
}

function snowFlakes() {
  return [22, 32, 42]
    .map(
      (x) =>
        `<g stroke="${COLORS.snow}" stroke-width="1.8" stroke-linecap="round"><path d="M${x} 50v8"/><path d="M${x - 3.5} 52.5l7 3"/><path d="M${x + 3.5} 52.5l-7 3"/></g>`
    )
    .join("");
}

function iconSvg(kind, isDay = true) {
  switch (kind) {
    case "clear":
      return isDay ? sun() : moon();
    case "mostly-clear":
      return `<g>${sun(22, 21, 7)}<g transform="translate(9 13) scale(.82)">${cloud()}</g></g>`;
    case "partly":
      return `<g>${sun(20, 20, 7)}<g transform="translate(8 14) scale(.86)">${cloud()}</g></g>`;
    case "cloudy":
      return `<g><g transform="translate(2 2) scale(.72)">${cloud("#e3ecf7")}</g><g transform="translate(13 15) scale(.82)">${cloud()}</g></g>`;
    case "fog":
      return `<g>${cloud()}<g stroke="${COLORS.cloudStroke}" stroke-width="2.4" stroke-linecap="round"><path d="M16 52h30"/><path d="M21 58h22"/></g></g>`;
    case "drizzle":
      return `<g>${cloud()}${rainDrops(2)}</g>`;
    case "rain":
      return `<g>${cloud()}${rainDrops(3)}</g>`;
    case "showers":
      return `<g>${sun(17, 18, 6)}<g transform="translate(6 12) scale(.9)">${cloud()}</g>${rainDrops(3)}</g>`;
    case "snow":
      return `<g>${cloud()}${snowFlakes()}</g>`;
    case "thunder":
      return `<g>${cloud()}<path d="M33 49l-7 10h6l-3 8 10-12h-6l3-6Z" fill="${COLORS.bolt}" stroke="${COLORS.bolt}" stroke-linejoin="round"/></g>`;
    default:
      return `<g>${cloud()}</g>`;
  }
}

/* ------------------------------------------------------------------ */
/* 初始化                                                              */
/* ------------------------------------------------------------------ */
async function init() {
  applyTheme(state.theme);
  syncUnitButtons();
  for (const [id, icon] of [
    ["layers-btn", "base"],
    ["labels-btn", "labels"],
    ["weather-inspect-btn", "weather"],
    ["terrain-btn", "terrain"],
    ["amap-btn", "amap"],
    ["wonders-btn", "wonders"],
    ["nature-btn", "nature"],
    ["measure-btn", "measure"],
    ["export-btn", "export"],
    ["bookmarks-btn", "bookmarks"],
  ]) {
    $(id).innerHTML = toolIcon(icon);
  }
  bindStaticUI();

  const config = await getJSON("/api/v1/config");
  state.config = config;
  state.sources = config.sources || [];
  const version = $("about-version");
  if (version) version.textContent = config.app?.version || "0.1.0";
  const svConfig = config.streetview || {};
  state.svProviders =
    Array.isArray(svConfig.providers) && svConfig.providers.length
      ? svConfig.providers
      : ["kartaview"];
  if (!state.svProviders.includes(state.svProvider)) {
    state.svProvider = svConfig.default || state.svProviders[0];
  }
  const prefetchConfig = config.prefetch || {};
  if (prefetchConfig.enabled === false) {
    state.prefetchEnabled = false;
    state.prefetchAvailable = false;
  }

  const params = new URLSearchParams(window.location.search);
  const latParam = Number.parseFloat(params.get("lat"));
  const lonParam = Number.parseFloat(params.get("lon"));
  const zoomParam = Number.parseFloat(params.get("zoom"));
  const linkView =
    Number.isFinite(latParam) && Number.isFinite(lonParam)
      ? {
          lat: latParam,
          lon: lonParam,
          zoom: Number.isFinite(zoomParam) ? zoomParam : 12,
        }
      : null;
  const saved = store.get("view", null);
  const view = linkView || saved || config.default_view;
  if (params.get("labels") === "0") state.labels = false;
  if (params.get("labels") === "1") state.labels = true;
  if (params.get("terrain") === "1") state.terrain = true;
  if (params.get("hillshade") === "1") state.hillshade = true;
  if (!state.base || !state.sources.some((s) => s.id === state.base)) {
    state.base =
      state.sources.find((s) => s.id === "esri-imagery")?.id ||
      state.sources.find((s) => s.category === "base")?.id;
  }
  const baseParam = params.get("base");
  if (
    baseParam &&
    state.sources.some((source) => source.id === baseParam && source.category === "base")
  ) {
    state.base = baseParam;
  }
  if (params.get("composite") === "1") state.composite = true;
  if (params.get("composite") === "0") state.composite = false;
  const extrasParam = params.get("extras");
  if (extrasParam !== null) {
    state.baseExtras = new Set(
      extrasParam
        .split(",")
        .map((id) => id.trim())
        .filter(Boolean)
    );
  }
  state.baseExtras = new Set(
    [...state.baseExtras].filter(
      (id) =>
        id !== state.base &&
        state.sources.some(
          (source) => source.id === id && source.category === "base" && !source.group
        )
    )
  );

  initMap(view);
  initRivers();
  initVolcanoes();
  initLakes();
  initMountains();
  initAreas();
  initWonders();
  if (state.composite && state.baseExtras.size) applyComposite();
  state.overlays = new WeatherOverlays(state.map.map, {
    opacity: state.opacity,
    units: state.units,
    onUpdate: renderLegend,
    onError: (message) => toast(message),
  });
  renderLayers();
  bindMapUI();
  initExtras();
  applyDeepLink();

  state.map.setLabels(state.labels, true);
  syncToolbar();
  state.urlReady = true;
  setTimeout(syncUrl, 0);
  // 健康检查会并发探测 12 个上游源，等首屏瓦片稳定后再跑，避免抢占连接。
  scheduleHealthCheck();
  if ("serviceWorker" in navigator) {
    const hadController = Boolean(navigator.serviceWorker.controller);
    let refreshing = false;
    navigator.serviceWorker.addEventListener("controllerchange", () => {
      // 新版本 Service Worker 接管后主动刷新一次，避免旧 app.js/map.js 混用。
      if (!hadController || refreshing) return;
      refreshing = true;
      window.location.reload();
    });
    navigator.serviceWorker.register("/sw.js").catch(() => {
      /* 本地 HTTP 或隐私模式下不可用，不影响主流程 */
    });
  }
}

function initMap(view) {
  state.map = new WoyouMap("map", {
    sources: state.sources,
    base: state.base,
    center: [view.lon, view.lat],
    zoom: view.zoom,
    onClick: handleMapClick,
    onMoveEnd: handleMoveEnd,
    onMouseMove: handleMouseMove,
    onStreetviewClick: (id) => {
      state.svGuard = Date.now();
      openStreetview(id);
    },
    onWonderClick: (props) => openWonderById(props.id),
    onVolcanoClick: (props) => openVolcanoById(props.id),
    onRiverClick: (props) => openRiver(props),
  });
  state.map.ready.then(() => {
    state.perf.mapReadyMs = Math.round(performance.now() - bootAt);
    updateStatus();
    updateAttribution();
    try {
      state.prefetch?.schedule(state.map.getBounds(), state.map.getZoom());
    } catch {
      /* 首屏预取失败不影响地图 */
    }
  });
}

/* ------------------------------------------------------------------ */
/* 收藏、分享、卷帘对比、年度时间轴、健康                                  */
/* ------------------------------------------------------------------ */
function initExtras() {
  state.healthPanel = new HealthPanel({
    fetchJSON: getJSON,
    getBase: () => state.base,
    toast,
    onSelect: (id) => {
      selectBase(id);
      state.healthPanel.close();
    },
    onDegrade: (fallback, broken) => {
      if (state.base === fallback.id) return;
      selectBase(fallback.id);
      toast(`${broken.name || "当前底图"} 不可用，已切换到 ${fallback.name}`);
    },
  });

  state.bookmarks = new BookmarksPanel({
    getView: () => {
      if (!state.map) return null;
      const center = state.map.getCenter();
      return { lat: center.lat, lon: center.lon, zoom: state.map.getZoom() };
    },
    getLabel: () => state.weatherLabel || "",
    toast,
    shouldRecord: () => state.recordVisits,
    locate: ({ lat, lon, zoom }) => {
      state.weatherLabel = "";
      state.map.setMarker(lat, lon);
      state.map.flyTo(lat, lon, Number(zoom) || 10);
    },
  });

  state.yearTimeline = new YearTimeline({
    sources: state.sources,
    currentId: state.base,
    onChange: (id) => selectBase(id),
  });

  state.measure = new MeasureTool({
    map: state.map.map,
    getFormat: formatCoords,
    toast,
    onChange: () => {},
  });
  $("measure-btn").addEventListener("click", () => state.measure.toggle());

  state.prefetch = new PrefetchScheduler({
    enabled: state.prefetchEnabled,
    getSources: () => {
      const ids = [state.base];
      if (state.composite) ids.push(...state.baseExtras);
      if (state.compare?.enabled && state.compareRight) ids.push(state.compareRight);
      return ids.filter((id) => state.sources.some((source) => source.id === id));
    },
  });

  const coordSelect = $("coord-format");
  coordSelect.value = state.coordFormat;
  coordSelect.addEventListener("change", () => {
    state.coordFormat = coordSelect.value;
    store.set("coordFormat", state.coordFormat);
    updateStatus();
    state.measure?.render();
  });
  const providerSelect = $("streetview-provider");
  providerSelect.replaceChildren();
  for (const provider of state.svProviders) {
    const option = document.createElement("option");
    option.value = provider;
    option.textContent = provider === "mapillary" ? "Mapillary（需 token）" : "KartaView";
    providerSelect.append(option);
  }
  providerSelect.value = state.svProvider;
  providerSelect.addEventListener("change", () => {
    state.svProvider = providerSelect.value;
    store.set("svProvider", state.svProvider);
    closeStreetview();
    if (state.streetview) refreshStreetview();
  });

  initCompareUI();
  initTerrain();
  initElevationUI();
  initNatureUI();
  initExportUI();
  bindShare();
  bindTileHealth();

  const record = $("record-visits");
  if (record) {
    record.checked = state.recordVisits;
    record.addEventListener("change", () => {
      state.recordVisits = record.checked;
      store.set("recordVisits", state.recordVisits);
    });
  }

  initAmapUI();

  const prefetchToggle = $("prefetch-toggle");
  if (prefetchToggle) {
    prefetchToggle.checked = state.prefetchEnabled;
    prefetchToggle.disabled = !state.prefetchAvailable;
    prefetchToggle.addEventListener("change", () => {
      state.prefetchEnabled = prefetchToggle.checked;
      store.set("prefetch", state.prefetchEnabled);
      state.prefetch?.setEnabled(state.prefetchEnabled);
      toast(state.prefetchEnabled ? "视口预取已开启" : "视口预取已关闭");
    });
  }
}

function bindTileHealth() {
  state.tileErrors = new Map();
  state.map.map.on("error", (event) => {
    const sourceId = String(event?.sourceId || "").replace(/^(base|weather)-/, "");
    if (!sourceId || !state.sources.some((source) => source.id === sourceId)) return;
    const now = Date.now();
    const entry = state.tileErrors.get(sourceId) || { count: 0, since: now };
    if (now - entry.since > 60000) {
      entry.count = 0;
      entry.since = now;
    }
    entry.count += 1;
    state.tileErrors.set(sourceId, entry);
    if (entry.count === 3 && !state.healthPanel?.loading) {
      loadHealth({ silent: true });
    }
  });
}

function initTerrain() {
  const terrainToggle = $("terrain-toggle");
  const hillshadeToggle = $("hillshade-toggle");
  const exaggeration = $("terrain-exag");
  if (!terrainToggle || !hillshadeToggle || !exaggeration) return;

  terrainToggle.checked = state.terrain;
  hillshadeToggle.checked = state.hillshade;
  exaggeration.value = String(state.terrainExag);
  $("terrain-exag-value").textContent = `${Number(state.terrainExag).toFixed(1)}×`;

  terrainToggle.addEventListener("change", () => setTerrain(terrainToggle.checked));
  hillshadeToggle.addEventListener("change", () => setHillshade(hillshadeToggle.checked));
  exaggeration.addEventListener("input", () => {
    state.terrainExag = Number(exaggeration.value);
    store.set("terrainExag", state.terrainExag);
    $("terrain-exag-value").textContent = `${state.terrainExag.toFixed(1)}×`;
    if (state.terrain) state.map.setTerrainExaggeration(state.terrainExag);
  });
  $("terrain-btn").addEventListener("click", async () => {
    const enable = !(state.terrain || state.hillshade);
    await setTerrain(enable);
    await setHillshade(enable);
  });

  state.map.ready.then(async () => {
    if (state.terrain) await setTerrain(true, false);
    if (state.hillshade) await setHillshade(true);
    syncTerrainUI();
  });
}

async function initRivers() {
  if (state.rivers) await ensureRivers();
}

async function ensureRivers() {
  if (state.riversLoaded) return true;
  if (!state.riversLoading) {
    state.riversLoading = (async () => {
      const data = await getJSON("/static/data/rivers.json");
      state.riverDetails = data.details || {};
      await state.map.loadRivers(data);
      state.riversLoaded = true;
      state.map.setRiversVisible(state.rivers);
      return true;
    })()
      .catch((error) => {
        console.error(error);
        return false;
      })
      .finally(() => {
        state.riversLoading = null;
      });
  }
  return state.riversLoading;
}

async function initVolcanoes() {
  if (state.volcanoesVisible) await ensureVolcanoes();
}

function volcanoGeoJSON(items) {
  return {
    type: "FeatureCollection",
    features: items
      .filter((item) => item.lat !== null && item.lon !== null)
      .map((item) => ({
        type: "Feature",
        geometry: { type: "Point", coordinates: [item.lon, item.lat] },
        properties: {
          id: item.id,
          name: item.name,
          type: item.type,
          status: item.status,
          elevation: item.elevation,
          lastEruption: item.lastEruption,
          country: item.country,
        },
      })),
  };
}

async function ensureVolcanoes() {
  if (state.volcanoesLoaded) return true;
  if (!state.volcanoesLoading) {
    state.volcanoesLoading = (async () => {
      if (typeof state.map.loadVolcanoes !== "function") {
        throw new Error("地图模块仍是旧版本（map.js 缺少火山图层），请强制刷新页面");
      }
      state.volcanoError = "";
      const data = await getJSON("/static/data/volcanoes.json");
      state.volcanoes = Array.isArray(data.items) ? data.items : [];
      for (const el of $$("[data-volcano-count]")) {
        el.textContent = `${state.volcanoes.length} 座`;
      }
      await state.map.loadVolcanoes(volcanoGeoJSON(state.volcanoes));
      state.volcanoesLoaded = true;
      state.map.setVolcanoesVisible(state.volcanoesVisible);
      return true;
    })()
      .catch((error) => {
        state.volcanoError = error?.message || String(error);
        console.error("火山数据加载失败：", error);
        return false;
      })
      .finally(() => {
        state.volcanoesLoading = null;
      });
  }
  return state.volcanoesLoading;
}

async function initLakes() {
  if (state.lakesVisible) await ensureLakes();
}

function lakeGeoJSON(items) {
  return {
    type: "FeatureCollection",
    features: items
      .filter((item) => item.lat !== null && item.lon !== null)
      .map((item) => ({
        type: "Feature",
        geometry: { type: "Point", coordinates: [item.lon, item.lat] },
        properties: { id: item.id, name: item.name, type: item.type },
      })),
  };
}

async function ensureLakes() {
  if (state.lakesLoaded) return true;
  if (!state.lakesLoading) {
    state.lakesLoading = (async () => {
      if (typeof state.map.loadNaturePoints !== "function") {
        throw new Error("地图模块仍是旧版本（map.js 缺少自然地理点图层），请强制刷新页面");
      }
      state.lakeError = "";
      const data = await getJSON("/static/data/lakes.json");
      state.lakes = Array.isArray(data.items) ? data.items : [];
      for (const el of $$("[data-lake-count]")) {
        el.textContent = `${state.lakes.length} 个`;
      }
      await state.map.loadNaturePoints({
        id: "lakes",
        data: lakeGeoJSON(state.lakes),
        color: "#1d7fd6",
        clusterColor: "#0f5fa8",
        radius: 5,
        onClick: (props) => openLakeById(props.id),
      });
      state.lakesLoaded = true;
      state.map.setNatureVisible?.("lakes", state.lakesVisible);
      return true;
    })()
      .catch((error) => {
        state.lakeError = error?.message || String(error);
        console.error("湖泊数据加载失败：", error);
        return false;
      })
      .finally(() => {
        state.lakesLoading = null;
      });
  }
  return state.lakesLoading;
}

async function setLakes(enabled) {
  const request = ++state.lakesRequest;
  if (enabled) {
    const loaded = await ensureLakes();
    if (request !== state.lakesRequest) return;
    if (!loaded) {
      toast(`湖泊数据加载失败：${state.lakeError || "请稍后重试"}`);
      enabled = false;
    }
  }
  if (request !== state.lakesRequest) return;
  state.lakesVisible = enabled;
  store.set("lakes", enabled);
  for (const toggle of [$("lakes-toggle"), $("nature-lakes-toggle")]) {
    if (toggle) toggle.checked = enabled;
  }
  state.map.setNatureVisible("lakes", enabled);
  if (!enabled && state.wonderId?.startsWith("lake-")) hideWonder();
  syncToolbar();
  updateAttribution();
  syncUrl();
}

function openLakeById(id) {
  const lake = state.lakes.find((item) => item.id === id);
  if (lake) openLake(lake);
}

function openLake(lake) {
  openWonder({
    id: `lake-${lake.id}`,
    name: lake.name,
    nameEn: lake.nameEn || "",
    category: "natural",
    categoryLabel: "自然地理",
    groupLabel: "湖泊",
    type: lake.type,
    location: lake.location,
    description: lake.description,
    subtitle: [lake.type, lake.location].filter(Boolean).join(" · "),
    kicker: "世界湖泊",
    badge: "湖泊",
    mark: "≈",
    facts: [
      ["类型", lake.type],
      ["面积", `${Number(lake.areaKm2).toLocaleString("zh-CN")} km²`],
      ["最大深度", `${Number(lake.maxDepthM).toLocaleString("zh-CN")} m`],
      ["海拔", `${Number(lake.elevationM).toLocaleString("zh-CN")} m`],
      ["国家/地区", lake.location],
      ["坐标", formatCoords(lake.lat, lake.lon)],
    ],
    sourceText: "数据：全球主要湖泊清单（编辑整理）",
    imageQuery: lake.imageQuery || lake.name,
  });
}

async function initMountains() {
  if (state.mountainsVisible) await ensureMountains();
}

function mountainGeoJSON(items) {
  return {
    type: "FeatureCollection",
    features: items
      .filter((item) => item.lat !== null && item.lon !== null)
      .map((item) => ({
        type: "Feature",
        geometry: { type: "Point", coordinates: [item.lon, item.lat] },
        properties: { id: item.id, name: item.name, kind: item.kind },
      })),
  };
}

async function ensureMountains() {
  if (state.mountainsLoaded) return true;
  if (!state.mountainsLoading) {
    state.mountainsLoading = (async () => {
      if (typeof state.map.loadNaturePoints !== "function") {
        throw new Error("地图模块仍是旧版本（map.js 缺少自然地理点图层），请强制刷新页面");
      }
      state.mountainError = "";
      const data = await getJSON("/static/data/mountains.json");
      state.mountains = Array.isArray(data.items) ? data.items : [];
      for (const el of $$("[data-mountain-count]")) {
        el.textContent = `${state.mountains.length} 个`;
      }
      await state.map.loadNaturePoints({
        id: "mountains",
        data: mountainGeoJSON(state.mountains),
        color: ["match", ["get", "kind"], "range", "#b45309", "#5b6b7a"],
        clusterColor: "#475569",
        radius: 5.5,
        onClick: (props) => openMountainById(props.id),
      });
      state.mountainsLoaded = true;
      state.map.setNatureVisible?.("mountains", state.mountainsVisible);
      return true;
    })()
      .catch((error) => {
        state.mountainError = error?.message || String(error);
        console.error("山峰数据加载失败：", error);
        return false;
      })
      .finally(() => {
        state.mountainsLoading = null;
      });
  }
  return state.mountainsLoading;
}

async function setMountains(enabled) {
  const request = ++state.mountainsRequest;
  if (enabled) {
    const loaded = await ensureMountains();
    if (request !== state.mountainsRequest) return;
    if (!loaded) {
      toast(`山峰数据加载失败：${state.mountainError || "请稍后重试"}`);
      enabled = false;
    }
  }
  if (request !== state.mountainsRequest) return;
  state.mountainsVisible = enabled;
  store.set("mountains", enabled);
  for (const toggle of [$("mountains-toggle"), $("nature-mountains-toggle")]) {
    if (toggle) toggle.checked = enabled;
  }
  state.map.setNatureVisible("mountains", enabled);
  if (!enabled && state.wonderId?.startsWith("mountain-")) hideWonder();
  syncToolbar();
  updateAttribution();
  syncUrl();
}

function openMountainById(id) {
  const mountain = state.mountains.find((item) => item.id === id);
  if (mountain) openMountain(mountain);
}

function openMountain(mountain) {
  const isRange = mountain.kind === "range";
  const groupLabel = mountain.type === "高原" ? "高原" : isRange ? "山脉" : "山峰";
  const height = `${Math.round(Number(mountain.elevation)).toLocaleString("zh-CN")} m`;
  const facts = isRange
    ? [
        ["类型", mountain.type],
        ["最高点", mountain.highestPoint || "—"],
        ["最高海拔", height],
        ["分布", mountain.location],
        ["坐标", formatCoords(mountain.lat, mountain.lon)],
      ]
    : [
        ["类型", mountain.type],
        ["海拔", height],
        ["所属山脉", mountain.range || "—"],
        ["国家/地区", mountain.location],
        ["坐标", formatCoords(mountain.lat, mountain.lon)],
      ];
  openWonder({
    id: `mountain-${mountain.id}`,
    name: mountain.name,
    nameEn: mountain.nameEn || "",
    category: "natural",
    categoryLabel: "自然地理",
    groupLabel,
    type: mountain.type,
    location: mountain.location,
    description: mountain.description,
    subtitle: [mountain.type, mountain.range || mountain.location].filter(Boolean).join(" · "),
    kicker: "世界山峰与山脉",
    badge: groupLabel,
    mark: "▲",
    facts,
    sourceText: "数据：全球主要山峰与山脉清单（编辑整理）",
    imageQuery: mountain.imageQuery || mountain.name,
  });
}

async function initAreas() {
  for (const id of AREA_IDS) {
    if (state.areas[id].visible) await ensureArea(id);
  }
}

function areaGeoJSON(items) {
  return {
    type: "FeatureCollection",
    features: items
      .filter((item) => item.geometry && item.geometry.coordinates)
      .map((item) => ({
        type: "Feature",
        geometry: item.geometry,
        properties: { id: item.id, name: item.name, type: item.type },
      })),
  };
}

async function ensureArea(id) {
  const layer = AREA_LAYERS[id];
  const area = state.areas[id];
  if (area.loaded) return true;
  if (!area.loading) {
    area.loading = (async () => {
      if (typeof state.map.loadNaturePolygons !== "function") {
        throw new Error("地图模块仍是旧版本（map.js 缺少自然地理面图层），请强制刷新页面");
      }
      area.error = "";
      const data = await getJSON(layer.file);
      area.items = Array.isArray(data.items) ? data.items : [];
      for (const el of $$(`[${layer.countAttr}]`)) {
        el.textContent = `${area.items.length} 个`;
      }
      await state.map.loadNaturePolygons({
        id,
        data: areaGeoJSON(area.items),
        fillColor: layer.fillColor,
        lineColor: layer.lineColor,
        labelColor: layer.labelColor,
        onClick: (props) => openAreaById(id, props.id),
      });
      area.loaded = true;
      state.map.setNaturePolygonVisible(id, area.visible);
      return true;
    })()
      .catch((error) => {
        area.error = error?.message || String(error);
        console.error(`${layer.noun}数据加载失败：`, error);
        return false;
      })
      .finally(() => {
        area.loading = null;
      });
  }
  return area.loading;
}

async function setArea(id, enabled) {
  const layer = AREA_LAYERS[id];
  const area = state.areas[id];
  const request = ++area.request;
  if (enabled) {
    const loaded = await ensureArea(id);
    if (request !== area.request) return;
    if (!loaded) {
      toast(`${layer.noun}数据加载失败：${area.error || "请稍后重试"}`);
      enabled = false;
    }
  }
  if (request !== area.request) return;
  area.visible = enabled;
  store.set(id, enabled);
  for (const toggle of [$(`${id}-toggle`), $(`nature-${id}-toggle`)]) {
    if (toggle) toggle.checked = enabled;
  }
  state.map.setNaturePolygonVisible(id, enabled);
  if (!enabled && state.wonderId?.startsWith(`${id}-`)) hideWonder();
  syncToolbar();
  updateAttribution();
  syncUrl();
}

function openAreaById(id, itemId) {
  const area = state.areas[id];
  const item = area.items.find((entry) => entry.id === itemId);
  if (item) openArea(id, item);
}

function openArea(id, item) {
  const layer = AREA_LAYERS[id];
  openWonder({
    id: `${id}-${item.id}`,
    name: item.name,
    nameEn: item.nameEn || "",
    category: "natural",
    categoryLabel: "自然地理",
    groupLabel: layer.badge,
    type: item.type,
    location: item.location,
    description: item.description,
    subtitle: [item.type, item.location].filter(Boolean).join(" · "),
    kicker: layer.kicker,
    badge: layer.badge,
    mark: layer.mark,
    facts: [...layer.facts(item), ["坐标", formatCoords(item.labelLat, item.labelLon)]],
    sourceText: layer.sourceText,
    imageQuery: item.imageQuery || item.name,
  });
}

function initAmapUI() {
  const keyInput = $("amap-key");
  const securityInput = $("amap-security");
  if (!keyInput || !securityInput) return;
  keyInput.value = store.get("amapKey", "");
  securityInput.value = store.get("amapSecurity", "");
  const save = () => {
    store.set("amapKey", keyInput.value.trim());
    store.set("amapSecurity", securityInput.value.trim());
  };
  keyInput.addEventListener("input", save);
  securityInput.addEventListener("input", save);
  state.amap = new AmapView();
  $("amap-open").addEventListener("click", () => void openAmap3D());
  $("amap-btn").addEventListener("click", () => void openAmap3D());
  $("amap-clear").addEventListener("click", clearAmapCredentials);
  $("amap-close").addEventListener("click", closeAmap3D);
  $("amap-sync").addEventListener("click", syncAmap3D);
}

function clearAmapCredentials() {
  store.remove("amapKey");
  store.remove("amapSecurity");
  $("amap-key").value = "";
  $("amap-security").value = "";
  closeAmap3D();
  toast("已清除本机保存的高德 Key 与安全密钥；如更换 Key 请刷新页面");
}

async function openAmap3D() {
  const key = $("amap-key").value.trim();
  const security = $("amap-security").value.trim();
  if (!key) {
    toast("请先填写高德 Web 端（JS API）Key");
    $("amap-key").focus();
    return;
  }
  if (!security) {
    toast("请填写高德安全密钥 securityJsCode");
    $("amap-security").focus();
    return;
  }
  store.set("amapKey", key);
  store.set("amapSecurity", security);
  closeSettings();
  $("amap-status").textContent = "正在打开高德 3D…";
  $("amap-view").classList.remove("hidden");
  document.body.classList.add("amap-mode");
  await new Promise((resolve) => setTimeout(resolve, 0));
  try {
    await state.amap.open({
      container: $("amap-map"),
      key,
      securityCode: security,
      center: state.map.getCenter(),
      zoom: state.map.getZoom(),
      theme: state.theme,
    });
  } catch (error) {
    $("amap-status").textContent = `加载失败：${error.message}`;
    toast(`高德 3D 加载失败：${error.message}`);
  }
}

function closeAmap3D() {
  state.amap?.close();
  $("amap-view")?.classList.add("hidden");
  document.body.classList.remove("amap-mode");
}

function syncAmap3D() {
  if (!state.amap?.map) {
    toast("请先打开高德 3D");
    return;
  }
  state.amap.setCenter(state.map.getCenter());
  toast("已同步主地图中心");
}

function initNatureUI() {
  const button = $("nature-btn");
  if (!button) return;
  const riversToggles = [$("rivers-toggle"), $("nature-rivers-toggle")].filter(Boolean);
  const volcanoToggles = [$("volcanoes-toggle"), $("nature-volcanoes-toggle")].filter(Boolean);
  const lakeToggles = [$("lakes-toggle"), $("nature-lakes-toggle")].filter(Boolean);
  const mountainToggles = [$("mountains-toggle"), $("nature-mountains-toggle")].filter(Boolean);
  for (const toggle of riversToggles) {
    toggle.checked = state.rivers;
    toggle.addEventListener("change", () => {
      void setRivers(toggle.checked);
    });
  }
  for (const toggle of volcanoToggles) {
    toggle.checked = state.volcanoesVisible;
    toggle.addEventListener("change", () => {
      void setVolcanoes(toggle.checked);
    });
  }
  for (const toggle of lakeToggles) {
    toggle.checked = state.lakesVisible;
    toggle.addEventListener("change", () => {
      void setLakes(toggle.checked);
    });
  }
  for (const toggle of mountainToggles) {
    toggle.checked = state.mountainsVisible;
    toggle.addEventListener("change", () => {
      void setMountains(toggle.checked);
    });
  }
  for (const id of AREA_IDS) {
    const toggles = [$(`${id}-toggle`), $(`nature-${id}-toggle`)].filter(Boolean);
    for (const toggle of toggles) {
      toggle.checked = state.areas[id].visible;
      toggle.addEventListener("change", () => {
        void setArea(id, toggle.checked);
      });
    }
  }
  button.addEventListener("click", () => {
    if ($("nature-panel").classList.contains("hidden")) openNaturePanel();
    else closeNaturePanel();
  });
  $("nature-close")?.addEventListener("click", closeNaturePanel);
  state.map.ready.then(() => {
    state.map.setRiversVisible(state.rivers);
    state.map.setVolcanoesVisible(state.volcanoesVisible);
    state.map.setNatureVisible?.("lakes", state.lakesVisible);
    state.map.setNatureVisible?.("mountains", state.mountainsVisible);
    for (const id of AREA_IDS) {
      state.map.setNaturePolygonVisible?.(id, state.areas[id].visible);
    }
  });
}

function openNaturePanel() {
  $("nature-panel").classList.remove("hidden");
  $("nature-btn").setAttribute("aria-expanded", "true");
  state.bookmarks?.close();
  closeExportPanel();
  $("layer-panel").classList.remove("open");
  $("layers-btn").setAttribute("aria-expanded", "false");
}

function closeNaturePanel() {
  $("nature-panel").classList.add("hidden");
  $("nature-btn").setAttribute("aria-expanded", "false");
}

async function setRivers(enabled) {
  const request = ++state.riversRequest;
  if (enabled) {
    const loaded = await ensureRivers();
    if (request !== state.riversRequest) return;
    if (!loaded) {
      toast("河流数据加载失败，请稍后重试");
      enabled = false;
    }
  }
  if (request !== state.riversRequest) return;
  state.rivers = enabled;
  store.set("rivers", enabled);
  for (const toggle of [$("rivers-toggle"), $("nature-rivers-toggle")]) {
    if (toggle) toggle.checked = enabled;
  }
  state.map.setRiversVisible(enabled);
  if (!enabled) state.map.clearSelectedBasins();
  if (!enabled && state.wonderId?.startsWith("river-")) hideWonder();
  syncToolbar();
  updateAttribution();
  syncUrl();
}

async function setVolcanoes(enabled) {
  const request = ++state.volcanoesRequest;
  if (enabled) {
    const loaded = await ensureVolcanoes();
    if (request !== state.volcanoesRequest) return;
    if (!loaded) {
      toast(`火山数据加载失败：${state.volcanoError || "请稍后重试"}`);
      enabled = false;
    }
  }
  if (request !== state.volcanoesRequest) return;
  state.volcanoesVisible = enabled;
  store.set("volcanoes", enabled);
  for (const toggle of [$("volcanoes-toggle"), $("nature-volcanoes-toggle")]) {
    if (toggle) toggle.checked = enabled;
  }
  state.map.setVolcanoesVisible(enabled);
  if (!enabled && state.wonderId?.startsWith("volcano-")) hideWonder();
  syncToolbar();
  updateAttribution();
  syncUrl();
}

function openVolcanoById(id) {
  const volcano = state.volcanoes.find((item) => item.id === id);
  if (volcano) openVolcano(volcano);
}

function openVolcano(volcano) {
  openWonder({
    id: `volcano-${volcano.id}`,
    name: volcano.name,
    nameEn: volcano.nameEn || "",
    category: "natural",
    categoryLabel: "自然地理",
    groupLabel: "火山",
    type: volcano.type,
    location: volcano.location,
    description: volcano.description,
    subtitle: [volcano.type, volcano.status, volcano.country].filter(Boolean).join(" · "),
    kicker: "世界火山",
    badge: "火山",
    mark: "▲",
    facts: [
      ["类型", volcano.type],
      ["海拔", `${Number(volcano.elevation).toLocaleString("zh-CN")} m`],
      ["最近喷发", volcano.lastEruption || "未知"],
      ["状态", volcano.status],
      ["国家/地区", volcano.location],
      ["坐标", formatCoords(volcano.lat, volcano.lon)],
    ],
    sourceText: "数据：世界主要火山清单（编辑整理）",
    imageQuery: volcano.imageQuery || volcano.name,
  });
}

function openRiver(props) {
  const detail = props.detailKey ? state.riverDetails[props.detailKey] : null;
  const facts = detail
    ? [
        ["长度", `${detail.lengthKm} km`],
        ["流域面积", `${Number(detail.basinKm2).toLocaleString("zh-CN")} km²`],
        ["河口", detail.mouth],
        ["流经国家", detail.countries],
      ]
    : [
        ["类型", "主要河流"],
        ["河段", props.nameEn || props.name || "—"],
      ];
  const basinIds = String(props.basinIds || "")
    .split(",")
    .map((id) => id.trim())
    .filter(Boolean);
  openWonder({
    id: `river-${props.name}`,
    name: props.nameZh || props.name || "河流",
    nameEn: detail?.nameEn || props.nameEn || "",
    category: "natural",
    categoryLabel: "河流",
    groupLabel: "水系",
    type: "河流",
    location: detail?.countries || "",
    description:
      detail?.description || `${props.name || "这条河流"} 是 Natural Earth 收录的主要河流。`,
    facts,
    subtitle: detail ? `${detail.lengthKm} km · ${detail.mouth}` : "全球主要河流",
    kicker: "世界河流",
    badge: "河流",
    mark: "≈",
    sourceText: "数据：Natural Earth 河流 / HydroBASINS 流域",
    imageQuery: detail?.imageQuery || props.nameEn || props.name || "",
  });
  state.map.setSelectedBasins(basinIds);
}

function initElevationUI() {
  const toggle = $("elevation-toggle");
  const opacity = $("elevation-opacity");
  const value = $("elevation-opacity-value");
  if (!toggle || !opacity || !value) return;
  toggle.checked = state.elevation;
  opacity.value = String(Math.round(state.elevationOpacity * 100));
  value.textContent = `${Math.round(state.elevationOpacity * 100)}%`;

  toggle.addEventListener("change", () => {
    void setElevation(toggle.checked);
  });
  opacity.addEventListener("input", () => {
    state.elevationOpacity = Number(opacity.value) / 100;
    store.set("elevationOpacity", state.elevationOpacity);
    value.textContent = `${Math.round(state.elevationOpacity * 100)}%`;
    if (state.elevation) {
      void state.map.setElevationOpacity(state.elevationOpacity);
    }
  });

  state.map.ready.then(() => {
    if (state.elevation) void setElevation(true);
  });
}

async function setElevation(enabled) {
  const ok = await state.map.setElevation(enabled, state.elevationOpacity);
  if (!ok) {
    toast("当前没有可用的海拔高程数据源");
    state.elevation = false;
    store.set("elevation", false);
    $("elevation-toggle").checked = false;
    return;
  }
  state.elevation = enabled;
  store.set("elevation", enabled);
  $("elevation-toggle").checked = enabled;
  updateAttribution();
  syncUrl();
}

async function setTerrain(enabled) {
  const available = await state.map.setTerrain(enabled, state.terrainExag);
  if (!available) {
    toast("当前没有可用的 DEM 地形数据源");
    state.terrain = false;
    store.set("terrain", false);
    $("terrain-toggle").checked = false;
    syncTerrainUI();
    return;
  }
  state.terrain = enabled;
  store.set("terrain", enabled);
  $("terrain-toggle").checked = enabled;
  if (enabled && !state.hillshade) await setHillshade(true);
  syncTerrainUI();
  updateAttribution();
  syncUrl();
}

async function setHillshade(enabled) {
  const available = await state.map.setHillshade(enabled);
  if (!available) {
    state.hillshade = false;
    store.set("hillshade", false);
    $("hillshade-toggle").checked = false;
    syncTerrainUI();
    return;
  }
  state.hillshade = enabled;
  store.set("hillshade", enabled);
  $("hillshade-toggle").checked = enabled;
  syncTerrainUI();
  updateAttribution();
  syncUrl();
}

function syncTerrainUI() {
  const active = state.terrain || state.hillshade;
  const button = $("terrain-btn");
  button.classList.toggle("active", active);
  button.setAttribute("aria-pressed", String(active));
  $("terrain-status").textContent = state.terrain ? "3D" : state.hillshade ? "阴影" : "DEM";
  $("terrain-exag").disabled = !state.terrain;
}

function initExportUI() {
  const minSelect = $("export-min");
  const maxSelect = $("export-max");
  for (let zoom = 6; zoom <= 15; zoom += 1) {
    for (const select of [minSelect, maxSelect]) {
      const option = document.createElement("option");
      option.value = String(zoom);
      option.textContent = `z${zoom}`;
      select.append(option);
    }
  }
  minSelect.value = "8";
  maxSelect.value = "12";

  $("export-btn").addEventListener("click", () => toggleExportPanel());
  $("export-close").addEventListener("click", () => closeExportPanel());
  minSelect.addEventListener("change", () => updateExportEstimate());
  maxSelect.addEventListener("change", () => updateExportEstimate());
  $("export-start").addEventListener("click", () => startExport());
  $("export-cancel").addEventListener("click", () => cancelExport());
  if (state.config?.export?.max_tiles) {
    $("export-limit").textContent = String(state.config.export.max_tiles);
  }
  renderExportSources();
}

function renderExportSources() {
  const container = $("export-sources");
  container.replaceChildren();
  const candidates = state.sources.filter(
    (source) =>
      source.exportable !== false &&
      ["base", "weather", "terrain"].includes(source.category) &&
      source.type !== "pmtiles" &&
      source.id !== "esri-terrain-clean"
  );
  const preferred = new Set(["eox-s2cloudless-2024", "gibs-clouds"]);
  for (const source of candidates) {
    const label = document.createElement("label");
    const input = document.createElement("input");
    input.type = "checkbox";
    input.value = source.id;
    input.checked = preferred.has(source.id);
    input.addEventListener("change", () => updateExportEstimate());
    const text = document.createElement("span");
    text.textContent = source.name;
    label.append(input, text);
    container.append(label);
  }
}

function toggleExportPanel(force) {
  const panel = $("export-panel");
  const open = typeof force === "boolean" ? force : panel.classList.contains("hidden");
  if (!open) {
    closeExportPanel();
    return;
  }
  revealPanel(panel, "export-btn");
  state.bookmarks?.close();
  closeNaturePanel();
  $("layer-panel").classList.remove("open");
  $("layers-btn").setAttribute("aria-expanded", "false");
  const bounds = state.map.getBounds();
  const west = bounds.getWest();
  const east = bounds.getEast();
  if (west > east) {
    toast("跨 180° 经线的区域暂不支持导出，请先缩小范围");
    closeExportPanel();
    return;
  }
  state.exportBbox = {
    west,
    south: bounds.getSouth(),
    east,
    north: bounds.getNorth(),
  };
  const current = Math.max(6, Math.min(15, Math.round(state.map.getZoom())));
  $("export-min").value = String(current);
  $("export-max").value = String(Math.min(15, current + 3));
  $("export-bbox").textContent =
    `${west.toFixed(3)}, ${bounds.getSouth().toFixed(3)} → ` +
    `${east.toFixed(3)}, ${bounds.getNorth().toFixed(3)}`;
  updateExportEstimate();
}

function closeExportPanel() {
  $("export-panel").classList.add("hidden");
  $("export-btn").classList.remove("active");
  $("export-btn").setAttribute("aria-pressed", "false");
}

function revealPanel(panel, buttonId) {
  panel.classList.remove("hidden");
  const button = $(buttonId);
  button.classList.add("active");
  button.setAttribute("aria-pressed", "true");
}

function selectedExportSources() {
  return [...document.querySelectorAll("#export-sources input:checked")].map(
    (input) => input.value
  );
}

function exportRequest() {
  return {
    ...state.exportBbox,
    min_zoom: Number($("export-min").value),
    max_zoom: Number($("export-max").value),
    sources: selectedExportSources(),
  };
}

let exportEstimateTimer = null;

function updateExportEstimate() {
  clearTimeout(exportEstimateTimer);
  exportEstimateTimer = setTimeout(async () => {
    const estimate = $("export-estimate");
    const sources = selectedExportSources();
    if (!sources.length) {
      estimate.textContent = "至少选择一个数据源";
      estimate.classList.add("bad");
      return;
    }
    if (!$("export-min").value || !$("export-max").value) return;
    if (Number($("export-min").value) > Number($("export-max").value)) {
      estimate.textContent = "最小缩放不能大于最大缩放";
      estimate.classList.add("bad");
      return;
    }
    estimate.textContent = "正在估算…";
    estimate.classList.remove("bad");
    try {
      const data = await sendJSON("/api/v1/export/estimate", "POST", exportRequest());
      const parts = data.sources
        .filter((item) => item.tiles)
        .map((item) => `${item.name} ${item.tiles}`)
        .join(" · ");
      estimate.textContent = data.too_many
        ? `共 ${data.total} 张，超过上限 ${data.max_tiles}；请缩小范围`
        : `共 ${data.total} 张瓦片${parts ? `（${parts}）` : ""}`;
      estimate.classList.toggle("bad", data.too_many || data.total === 0);
    } catch (error) {
      estimate.textContent = `估算失败：${error.message}`;
      estimate.classList.add("bad");
    }
  }, 260);
}

async function startExport() {
  const button = $("export-start");
  const sources = selectedExportSources();
  if (!state.exportBbox || !sources.length) {
    toast("请先选择数据源");
    return;
  }
  if (sources.length > 8) {
    toast("最多同时选择 8 个数据源");
    return;
  }
  button.disabled = true;
  button.textContent = "正在创建任务…";
  try {
    const job = await sendJSON("/api/v1/export", "POST", exportRequest());
    state.exportJob = job;
    $("export-progress").classList.remove("hidden");
    $("export-download").classList.add("hidden");
    renderExportJob(job);
    pollExport(job.id);
  } catch (error) {
    toast(`导出失败：${error.message}`);
  } finally {
    button.disabled = false;
    button.textContent = "开始导出";
  }
}

async function cancelExport() {
  const job = state.exportJob;
  if (!job || job.status !== "running") return;
  const button = $("export-cancel");
  button.disabled = true;
  button.textContent = "取消中…";
  try {
    state.exportJob = await sendJSON(`/api/v1/export/${job.id}/cancel`, "POST");
    renderExportJob(state.exportJob);
  } catch (error) {
    toast(`取消失败：${error.message}`);
    button.disabled = false;
    button.textContent = "取消任务";
  }
}

function renderExportJob(job) {
  const total = job.total || 0;
  const percent = total ? Math.min(100, (job.done / total) * 100) : 0;
  $("export-bar").style.width = `${percent}%`;
  const cancel = $("export-cancel");
  const running = job.status === "running";
  cancel.classList.toggle("hidden", !running);
  cancel.disabled = Boolean(job.cancelling);
  cancel.textContent = job.cancelling ? "取消中…" : "取消任务";
  $("export-status").textContent =
    job.status === "done"
      ? `完成：${job.done} 张${job.failed ? `，失败 ${job.failed} 张` : ""} · ${formatBytes(job.bytes)}`
      : job.status === "error"
        ? `失败：${job.error || "未知错误"}`
        : job.status === "cancelled"
          ? `已取消：已抓取 ${job.done} / ${total} 张`
          : job.cancelling
            ? `正在取消（已抓取 ${job.done} / ${total} 张）`
            : `已抓取 ${job.done} / ${total} 张${job.failed ? ` · 失败 ${job.failed}` : ""}`;
  const link = $("export-download");
  if (job.status === "done") {
    link.href = `/api/v1/export/${job.id}/download`;
    link.classList.remove("hidden");
  } else {
    link.classList.add("hidden");
  }
}

function pollExport(jobId) {
  clearTimeout(state.exportTimer);
  state.exportTimer = setTimeout(async () => {
    try {
      const job = await getJSON(`/api/v1/export/${jobId}`);
      state.exportJob = job;
      renderExportJob(job);
      if (job.status === "running") {
        pollExport(jobId);
      } else if (job.status === "done") {
        toast(`离线包已生成，共 ${job.done} 张瓦片`);
      } else if (job.status === "cancelled") {
        toast("导出已取消");
      }
    } catch (error) {
      $("export-status").textContent = `查询失败：${error.message}`;
    }
  }, 700);
}

function bindShare() {
  $("share-btn").addEventListener("click", copyViewLink);
}

async function copyViewLink() {
  syncUrl();
  const link = window.location.href;
  try {
    await navigator.clipboard.writeText(link);
    toast("视角链接已复制");
    return;
  } catch {
    /* 非安全上下文可能没有剪贴板权限，退回 execCommand */
  }
  const field = document.createElement("textarea");
  field.value = link;
  field.setAttribute("readonly", "");
  field.style.position = "fixed";
  field.style.opacity = "0";
  document.body.append(field);
  field.select();
  let copied = false;
  try {
    copied = document.execCommand("copy");
  } catch {
    copied = false;
  }
  field.remove();
  toast(copied ? "视角链接已复制" : link);
}

/** 把当前视角写回地址栏，复制链接或刷新都能复原。 */
function syncUrl() {
  if (!state.urlReady || !state.map) return;
  const url = new URL(window.location.href);
  const center = state.map.getCenter();
  url.searchParams.set("lat", center.lat.toFixed(4));
  url.searchParams.set("lon", center.lon.toFixed(4));
  url.searchParams.set("zoom", state.map.getZoom().toFixed(2));
  if (state.base) url.searchParams.set("base", state.base);
  else url.searchParams.delete("base");
  if (state.composite && state.baseExtras.size) {
    url.searchParams.set("composite", "1");
    url.searchParams.set("extras", [...state.baseExtras].join(","));
  } else {
    url.searchParams.delete("composite");
    url.searchParams.delete("extras");
  }
  if (state.compare?.enabled && state.compareRight) {
    url.searchParams.set("compare", state.compareRight);
  } else if (state.comparePending) {
    url.searchParams.set("compare", state.comparePending);
  } else {
    url.searchParams.delete("compare");
  }
  if (state.rivers) url.searchParams.set("rivers", "1");
  else url.searchParams.delete("rivers");
  if (state.volcanoesVisible) url.searchParams.set("volcanoes", "1");
  else url.searchParams.delete("volcanoes");
  if (state.lakesVisible) url.searchParams.set("lakes", "1");
  else url.searchParams.delete("lakes");
  if (state.mountainsVisible) url.searchParams.set("mountains", "1");
  else url.searchParams.delete("mountains");
  for (const id of AREA_IDS) {
    if (state.areas[id].visible) url.searchParams.set(id, "1");
    else url.searchParams.delete(id);
  }
  const layers = activeLayers();
  if (layers.length) url.searchParams.set("layer", layers.join(","));
  else url.searchParams.delete("layer");
  if (state.labels) url.searchParams.delete("labels");
  else url.searchParams.set("labels", "0");
  if (state.terrain) url.searchParams.set("terrain", "1");
  else url.searchParams.delete("terrain");
  if (state.hillshade) url.searchParams.set("hillshade", "1");
  else url.searchParams.delete("hillshade");
  if (state.elevation) url.searchParams.set("elevation", "1");
  else url.searchParams.delete("elevation");
  history.replaceState(null, "", url);
}

function activeLayers() {
  const layers = [];
  if (state.envActive.has("temperature")) layers.push("temperature");
  if (state.envActive.has("airquality")) layers.push("airquality");
  for (const id of [...state.weatherActive].sort()) layers.push(id);
  if (state.streetview) layers.push("streetview");
  if (state.weatherInspect) layers.push("weather");
  return layers;
}

function initCompareUI() {
  const toggle = $("compare-toggle");
  const select = $("compare-select");
  if (!toggle || !select) return;
  const bases = state.sources.filter((source) => source.category === "base" && !source.group);
  for (const source of bases) {
    const option = document.createElement("option");
    option.value = source.id;
    option.textContent = source.name;
    select.append(option);
  }
  const preferred = state.base === "esri-imagery" ? "osm" : "esri-imagery";
  select.value = bases.some((source) => source.id === preferred) ? preferred : bases[0]?.id || "";

  toggle.addEventListener("change", () => toggleCompare(toggle.checked, select.value));
  select.addEventListener("change", () => {
    if (state.compare?.enabled) {
      state.compare.setRight(select.value);
      state.compareRight = select.value;
      syncUrl();
    }
  });

  const param = new URLSearchParams(window.location.search).get("compare");
  if (param && bases.some((source) => source.id === param)) {
    toggle.checked = true;
    select.value = param;
    state.map.ready.then(() => toggleCompare(true, param));
  }
}

function toggleCompare(enabled, rightId) {
  const controls = $("compare-controls");
  if (!enabled) {
    state.compare?.disable();
    state.compare = null;
    state.compareRight = "";
    state.comparePending = "";
    controls.classList.add("hidden");
    $("compare-toggle").checked = false;
    syncUrl();
    return;
  }
  if (state.composite) {
    state.composite = false;
    store.set("composite", false);
    state.baseExtras.clear();
    store.set("baseExtras", []);
    $("composite-toggle").checked = false;
    applyComposite();
    renderBaseList();
  }
  if (!state.compare) {
    state.compare = new CompareView({ map: state.map.map, sources: state.sources });
  }
  if (!state.compare.enable(rightId)) {
    toast("该底图不支持卷帘对比");
    $("compare-toggle").checked = false;
    return;
  }
  state.compareRight = rightId;
  state.comparePending = "";
  $("compare-select").value = rightId;
  controls.classList.remove("hidden");
  syncUrl();
}

/* ------------------------------------------------------------------ */
/* 图层                                                                */
/* ------------------------------------------------------------------ */
function glyph(icon) {
  return GLYPHS[icon] || GLYPHS.default;
}

function applyDeepLink() {
  if (new URLSearchParams(window.location.search).get("rivers") === "1") {
    state.rivers = true;
    $("rivers-toggle").checked = true;
    void setRivers(true);
  }
  if (new URLSearchParams(window.location.search).get("volcanoes") === "1") {
    state.volcanoesVisible = true;
    $("volcanoes-toggle").checked = true;
    void setVolcanoes(true);
  }
  if (new URLSearchParams(window.location.search).get("lakes") === "1") {
    state.lakesVisible = true;
    $("lakes-toggle").checked = true;
    void setLakes(true);
  }
  if (new URLSearchParams(window.location.search).get("mountains") === "1") {
    state.mountainsVisible = true;
    $("mountains-toggle").checked = true;
    void setMountains(true);
  }
  for (const id of AREA_IDS) {
    if (new URLSearchParams(window.location.search).get(id) === "1") {
      state.areas[id].visible = true;
      const toggle = $(`${id}-toggle`);
      if (toggle) toggle.checked = true;
      void setArea(id, true);
    }
  }
  if (new URLSearchParams(window.location.search).get("elevation") === "1") {
    state.elevation = true;
    $("elevation-toggle").checked = true;
    void setElevation(true);
  }
  const raw = new URLSearchParams(window.location.search).get("layer");
  if (!raw) return;
  for (const name of raw
    .split(",")
    .map((item) => item.trim())
    .filter(Boolean)) {
    if (name === "radar") {
      toggleRadar(true);
      continue;
    }
    if (name === "streetview") {
      if (!state.streetview) toggleStreetview();
      continue;
    }
    if (name === "weather") {
      if (!state.weatherInspect) $("weather-inspect-btn").click();
      continue;
    }
    const id = name === "wind" ? "temperature" : name;
    const items = [...$$("#env-list .layer-item"), ...$$("#weather-list .layer-item")];
    items.find((element) => element.dataset.id === id)?.click();
  }
}

function makeLayerItem(source, withSwitch, compact = true) {
  const item = document.createElement(withSwitch && compact ? "button" : "div");
  item.className = "layer-item";
  if (withSwitch && compact) {
    item.type = "button";
    item.classList.add("layer-tool");
    item.setAttribute("aria-label", `${source.name}：${source.description || ""}`);
    item.setAttribute("aria-pressed", "false");
    item.dataset.tooltip = `${source.name} · ${source.description || ""}`;
    item.innerHTML = toolIcon(source.id);
    item.dataset.id = source.id;
    return item;
  }
  item.dataset.id = source.id;

  const icon = document.createElement("div");
  icon.className = "layer-icon";
  icon.textContent = glyph(source.icon || source.id);

  const text = document.createElement("div");
  text.className = "layer-text";
  const strong = document.createElement("strong");
  strong.textContent = source.name;
  const span = document.createElement("span");
  span.textContent = source.description || "";
  text.append(strong, span);

  const control = document.createElement("div");
  control.className = withSwitch ? "layer-switch" : "layer-radio";

  item.append(icon, text, control);
  return item;
}

function renderLayers() {
  renderBaseList();

  const weatherList = $("weather-list");
  weatherList.replaceChildren();
  const radarItem = makeLayerItem(
    {
      id: "radar",
      name: "雷达回波",
      description: "RainViewer · 近 2 小时",
      icon: "radar",
    },
    true
  );
  radarItem.addEventListener("click", () => toggleRadar());
  weatherList.append(radarItem);

  for (const source of state.sources.filter((s) => s.category === "weather")) {
    const item = makeLayerItem(source, true);
    item.addEventListener("click", () => toggleWeatherSource(source.id, item));
    weatherList.append(item);
  }

  const streetviewList = $("streetview-list");
  streetviewList.replaceChildren();
  const streetviewItem = makeLayerItem(
    {
      id: "streetview",
      name: "街景照片",
      description: "KartaView · 点击蓝点查看",
      icon: "street",
    },
    true
  );
  streetviewItem.addEventListener("click", () => toggleStreetview());
  streetviewList.append(streetviewItem);

  const envList = $("env-list");
  envList.replaceChildren();
  const envSources = [
    {
      id: "temperature",
      name: "气温与风场",
      description: "气温热力图和风场一起开启或关闭",
      icon: "temp",
    },
    {
      id: "airquality",
      name: "空气质量",
      description: "US AQI · CAMS",
      icon: "air",
    },
  ];
  for (const env of envSources) {
    const item = makeLayerItem(env, true);
    item.addEventListener("click", () => toggleEnv(env.id));
    envList.append(item);
  }

  const slider = $("opacity-slider");
  slider.value = String(Math.round(state.opacity * 100));
  $("opacity-value").textContent = `${Math.round(state.opacity * 100)}%`;
}

function renderBaseList() {
  const baseList = $("base-list");
  baseList.replaceChildren();
  const composite = state.composite;
  for (const source of state.sources.filter((s) => s.category === "base" && s.group !== "annual")) {
    const item = makeLayerItem(source, composite, false);
    const selected = source.id === state.base || (composite && state.baseExtras.has(source.id));
    if (selected) item.classList.add("active");
    item.addEventListener("click", () => {
      if (state.composite) toggleCompositeBase(source.id);
      else selectBase(source.id);
    });
    baseList.append(item);
  }
  $("composite-toggle").checked = composite;
  $("composite-controls").classList.toggle("hidden", !composite);
  $("composite-opacity").value = String(Math.round(state.compositeOpacity * 100));
  $("composite-opacity-value").textContent = `${Math.round(state.compositeOpacity * 100)}%`;
}

async function applyComposite() {
  const ids = [state.base, ...state.baseExtras];
  if (state.composite) {
    await state.map.setBaseLayers(state.base, ids, state.compositeOpacity);
  } else {
    await state.map.setBase(state.base);
  }
}

function toggleCompositeBase(id) {
  const selected = new Set([state.base, ...state.baseExtras]);
  if (selected.has(id)) {
    selected.delete(id);
    if (!selected.size) return;
    if (id === state.base) {
      state.base = selected.values().next().value;
    }
  } else {
    selected.add(id);
  }
  state.baseExtras = new Set([...selected].filter((item) => item !== state.base));
  store.set("base", state.base);
  store.set("baseExtras", [...state.baseExtras]);
  applyComposite();
  renderBaseList();
  updateStatus();
  updateAttribution();
  syncUrl();
}

async function selectBase(id) {
  state.base = id;
  store.set("base", id);
  await state.map.setBase(id);
  state.yearTimeline?.setCurrent(id);
  renderBaseList();
  updateStatus();
  updateAttribution();
  syncUrl();
  try {
    state.prefetch?.schedule(state.map.getBounds(), state.map.getZoom());
  } catch {
    /* 底图切换后预取失败不影响显示 */
  }
}

async function toggleWeatherSource(id, item) {
  const active = state.weatherActive.has(id);
  if (active) {
    state.weatherActive.delete(id);
    item.classList.remove("active");
    await state.map.setWeatherVisible(id, false);
  } else {
    state.weatherActive.add(id);
    item.classList.add("active");
    await state.map.setWeatherVisible(id, true);
    await state.map.setWeatherOpacity(id, state.opacity);
  }
  updateAttribution();
  syncUrl();
}

function toggleEnv(id) {
  const enabled = !state.envActive.has(id);
  state.envActive.clear();
  if (enabled) state.envActive.add(id);
  state.overlays.setKind("temperature", enabled && id === "temperature");
  state.overlays.setKind("air", enabled && id === "airquality");
  state.overlays.setWind(enabled && id === "temperature");
  $$("#env-list .layer-item").forEach((button) => {
    button.classList.toggle("active", state.envActive.has(button.dataset.id));
  });
  syncToolbar();
  renderLegend();
  updateAttribution();
  syncUrl();
}

function hideWeather() {
  ++state.requestId;
  $("weather-card").classList.add("hidden");
  $("weather-card").removeAttribute("aria-busy");
}

function syncToolbar() {
  $("labels-btn").classList.toggle("active", state.labels);
  $("weather-inspect-btn").classList.toggle("active", state.weatherInspect);
  $("nature-btn").classList.toggle(
    "active",
    state.rivers ||
      state.volcanoesVisible ||
      state.lakesVisible ||
      state.mountainsVisible ||
      AREA_IDS.some((id) => state.areas[id].visible)
  );
  $("wonders-btn").classList.toggle("active", state.wondersVisible);
  $$(".layer-tool").forEach((button) => {
    button.setAttribute("aria-pressed", String(button.classList.contains("active")));
  });
}

function toolIcon(id) {
  const paths = {
    temperature:
      '<path d="M10 14.5V5a2 2 0 0 1 4 0v9.5a4 4 0 1 1-4 0Z"/><path d="M12 8v9m5-9h4m-3 4h3"/>',
    radar:
      '<circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="5"/><path d="m12 12 6-7M12 3v9h9"/>',
    "gibs-clouds": '<path d="M6 18a5 5 0 1 1 1-10 6 6 0 0 1 11 2 4 4 0 0 1 0 8Z"/>',
    airquality: '<path d="M3 8h12a3 3 0 1 0-3-3M3 12h16a3 3 0 1 1-3 3M3 16h6a3 3 0 1 1-3 3"/>',
    streetview: '<path d="M3 7h4l2-3h6l2 3h4v13H3Z"/><circle cx="12" cy="13" r="4"/>',
    labels: '<path d="m3 20 5-16 8 16M5 14h9m3-7h5m-3 0v13"/>',
    weather:
      '<circle cx="9" cy="9" r="4"/><path d="M9 1v2M1 9h2m1-5 2 2m9-2-2 2M7 20h11a4 4 0 0 0 0-8 5 5 0 0 0-9 3 3 3 0 0 0-2 5Z"/>',
    base: '<path d="m12 3 10 5-10 5L2 8Zm-10 9 10 5 10-5M2 16l10 5 10-5"/>',
    bookmarks:
      '<path d="m12 3 2.7 5.6 6.1.9-4.4 4.3 1 6.1-5.4-2.9-5.4 2.9 1-6.1L3.2 9.5l6.1-.9Z"/>',
    terrain: '<path d="m3 20 6-11 4 7 3-5 5 9Z"/><path d="M14 9h.01"/>',
    amap: '<path d="m12 3 8 4.5v9L12 21l-8-4.5v-9Z"/><path d="M12 3v18M4 7.5l8 4.5 8-4.5"/>',
    river:
      '<path d="M3 7c3 0 3 2 6 2s3-2 6-2 3 2 6 2M3 13c3 0 3 2 6 2s3-2 6-2 3 2 6 2M3 19c3 0 3 2 6 2s3-2 6-2 3 2 6 2"/>',
    nature:
      '<path d="m3 20 6-10 4 6 3-4 5 8Z"/><path d="M3 16c2 0 2 1.5 4 1.5S9 16 11 16s2 1.5 4 1.5S17 16 19 16"/>',
    wonders: '<path d="M12 3 3 12l9 9 9-9Z"/><path d="M12 7v10"/>',
    measure: '<path d="m4 17 13-13 3 3L7 20H4Z"/><path d="m13 8 3 3M9 12l2 2"/>',
    export:
      '<path d="M12 3v12m0 0 4-4m-4 4-4-4"/><path d="M4 17v2a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-2"/>',
  };
  return `<svg viewBox="0 0 24 24" aria-hidden="true">${paths[id] || paths.base}</svg>`;
}

function renderLegend() {
  const container = $("layer-legend");
  const info = state.overlays?.legend();
  if (!info) {
    container.classList.add("hidden");
    container.replaceChildren();
    return;
  }
  container.classList.remove("hidden");
  container.replaceChildren();

  const head = document.createElement("div");
  head.className = "legend-head";
  const title = document.createElement("strong");
  title.textContent = info.title;
  const subtitle = document.createElement("span");
  subtitle.textContent = info.subtitle || "";
  head.append(title, subtitle);
  container.append(head);

  if (info.gradient) {
    const bar = document.createElement("div");
    bar.className = "legend-bar";
    bar.style.background = info.gradient;
    const labels = document.createElement("div");
    labels.className = "legend-labels";
    for (const label of info.labels || []) {
      const span = document.createElement("span");
      span.textContent = label;
      labels.append(span);
    }
    container.append(bar, labels);
  }

  if (info.note) {
    const note = document.createElement("div");
    note.className = "legend-note";
    note.textContent = info.note;
    container.append(note);
  }
}

function toggleStreetview() {
  state.streetview = !state.streetview;
  $$("#streetview-list .layer-item").forEach((element) => {
    element.classList.toggle("active", state.streetview);
  });
  syncToolbar();
  if (state.streetview) {
    refreshStreetview();
  } else {
    state.svImages = [];
    state.svIndex = 0;
    state.map.clearStreetview();
    $("sv-status").textContent = "街景 · 未开启";
    closeStreetview();
  }
  updateAttribution();
  syncUrl();
}

async function refreshStreetview() {
  if (!state.streetview) return;
  const status = $("sv-status");
  if (state.map.getZoom() < 13) {
    state.map.clearStreetview();
    state.svImages = [];
    status.textContent = "请放大到街道级别（z≥13）";
    return;
  }
  const center = state.map.getCenter();
  const providerName = state.svProvider === "mapillary" ? "Mapillary" : "KartaView";
  status.textContent = `正在查找 ${providerName} 街景…`;
  try {
    const data = await getJSON(
      `/api/v1/streetview?lat=${center.lat.toFixed(5)}&lon=${center.lon.toFixed(5)}` +
        `&radius=500&limit=100&provider=${encodeURIComponent(state.svProvider)}`
    );
    if (!state.streetview) return;
    state.svImages = data.images || [];
    state.svFailed.clear();
    await state.map.setStreetview(state.svImages);
    if (state.svImages.length) {
      status.textContent = `${data.source || providerName} · ${state.svImages.length} 张 · 点击蓝点查看`;
      const autoOpen = new URLSearchParams(window.location.search).get("sv") === "1";
      if (autoOpen && !state.svAutoOpened) {
        state.svAutoOpened = true;
        openStreetview(state.svImages[0].id);
      }
    } else {
      status.replaceChildren();
      status.append("500 米内没有街景。");
      const demo = document.createElement("button");
      demo.type = "button";
      demo.className = "ghost-btn";
      demo.textContent = "去柏林看看";
      demo.style.marginLeft = "8px";
      demo.style.padding = "2px 8px";
      demo.style.fontSize = "10px";
      demo.addEventListener("click", () => state.map.flyTo(52.5, 13.4, 16));
      status.append(demo);
    }
  } catch (error) {
    if (state.streetview) status.textContent = `${providerName} 接口暂时不可用，请稍后重试`;
    toast("街景加载失败，请稍后再试");
    console.error(error);
  }
}

function openStreetview(id) {
  const index = state.svImages.findIndex((image) => image.id === id);
  if (index < 0) return;
  state.svIndex = index;
  $("streetview-modal").classList.remove("hidden");
  showStreetview();
}

function destroyStreetviewViewer() {
  if (state.svViewer) {
    try {
      state.svViewer.destroy();
    } catch {
      /* 忽略 Pannellum 重复销毁 */
    }
    state.svViewer = null;
  }
  const pano = $("sv-pano");
  if (pano) {
    pano.classList.add("hidden");
    pano.replaceChildren();
  }
  const image = $("sv-image");
  if (image) {
    image.onload = null;
    image.onerror = null;
  }
}

function showStreetview() {
  const image = state.svImages[state.svIndex];
  if (!image) return;
  const img = $("sv-image");
  const empty = $("sv-empty");
  const pano = $("sv-pano");
  destroyStreetviewViewer();
  img.classList.add("hidden");
  pano.classList.add("hidden");
  empty.classList.add("hidden");
  const url = `/api/v1/streetview/image/${encodeURIComponent(image.id)}`;

  if (image.is_pano && window.pannellum) {
    pano.classList.remove("hidden");
    try {
      state.svViewer = window.pannellum.viewer("sv-pano", {
        type: "equirectangular",
        panorama: url,
        autoLoad: true,
        showControls: false,
        compass: false,
        hfov: 100,
        backgroundColor: [8, 14, 22],
        strings: { loading: "正在加载全景…" },
      });
    } catch (error) {
      console.error(error);
      pano.classList.add("hidden");
      img.src = url;
      img.classList.remove("hidden");
    }
  } else {
    empty.classList.remove("hidden");
    empty.textContent = "正在加载街景图片…";
    img.onload = () => {
      img.classList.remove("hidden");
      empty.classList.add("hidden");
    };
    img.onerror = () => {
      img.classList.add("hidden");
      empty.classList.remove("hidden");
      state.svFailed.add(image.id);
      const remaining = state.svImages.filter((item) => !state.svFailed.has(item.id));
      if (remaining.length) {
        empty.textContent = "这张照片已失效，正在切换下一张…";
        const next = state.svImages.findIndex((item) => !state.svFailed.has(item.id));
        state.svIndex = next;
        setTimeout(() => {
          if (!$("streetview-modal").classList.contains("hidden")) showStreetview();
        }, 700);
      } else {
        empty.textContent = "当前区域没有可用的街景照片";
      }
    };
    img.src = url;
  }

  const bits = [
    image.provider === "mapillary" ? "Mapillary" : "KartaView",
    image.captured ? image.captured.slice(0, 10) : null,
    image.is_pano ? "全景照片" : "街道照片",
    image.heading !== null && image.heading !== undefined ? `${Math.round(image.heading)}°` : null,
    image.distance !== undefined ? `${Math.round(image.distance)} m` : null,
  ].filter(Boolean);
  $("sv-meta").textContent = bits.join(" · ") || "—";
  $("sv-count").textContent = `${state.svIndex + 1} / ${state.svImages.length}`;
}

function closeStreetview() {
  $("streetview-modal").classList.add("hidden");
  destroyStreetviewViewer();
  const img = $("sv-image");
  img.removeAttribute("src");
  img.classList.add("hidden");
}

function stepStreetview(delta) {
  const total = state.svImages.length;
  if (!total) return;
  for (let step = 1; step <= total; step += 1) {
    const index = (state.svIndex + delta * step + total * total) % total;
    if (!state.svFailed.has(state.svImages[index].id)) {
      state.svIndex = index;
      showStreetview();
      return;
    }
  }
  toast("当前区域没有可用的街景照片");
}

function updateAttribution() {
  syncToolbar();
  const parts = [];
  const baseIds = state.composite ? [state.base, ...state.baseExtras] : [state.base];
  for (const id of baseIds) {
    const source = state.sources.find((item) => item.id === id);
    if (source?.attribution && !parts.includes(source.attribution)) {
      parts.push(source.attribution);
    }
  }
  const embeddedBase = ["osm", "esri-street", "osm-hot", "esri-topo"].includes(state.base);
  if (!state.labels) {
    // 关闭标识后，街道栅格实际使用的是无标注替代源。
    const cleanId = state.base === "esri-topo" ? "esri-terrain-clean" : "esri-light";
    if (["osm", "esri-street", "osm-hot", "esri-topo"].includes(state.base)) {
      const clean = state.sources.find((item) => item.id === cleanId);
      if (clean?.attribution && !parts.includes(clean.attribution)) {
        parts.push(clean.attribution);
      }
    }
  }
  const labelCredit = "© OpenMapTiles © OpenStreetMap contributors";
  if (state.labels && !embeddedBase && !parts.includes(labelCredit)) {
    parts.push(labelCredit);
  }
  if (state.elevation) {
    const elevation = state.sources.find((source) => source.id === "gibs-elevation");
    if (elevation?.attribution && !parts.includes(elevation.attribution)) {
      parts.push(elevation.attribution);
    }
  }
  if (state.rivers) {
    parts.push("Natural Earth rivers · HydroBASINS");
  }
  if (state.volcanoesVisible) {
    parts.push("世界主要火山清单（编辑整理）");
  }
  if (state.lakesVisible) {
    parts.push("全球主要湖泊清单（编辑整理）");
  }
  if (state.mountainsVisible) {
    parts.push("全球主要山峰与山脉清单（编辑整理）");
  }
  for (const id of AREA_IDS) {
    if (state.areas[id].visible) parts.push(AREA_LAYERS[id].sourceText.replace(/^数据：/, ""));
  }
  for (const id of state.weatherActive) {
    if (id === "radar") {
      parts.push("RainViewer");
      continue;
    }
    const source = state.sources.find((s) => s.id === id);
    if (source?.attribution) parts.push(source.attribution);
  }
  if (state.envActive.has("airquality")) parts.push("CAMS / Open-Meteo");
  else if (state.envActive.size) parts.push("Open-Meteo");
  if (state.terrain || state.hillshade) parts.push("Mapzen / AWS Terrain Tiles");
  if (state.streetview) parts.push("KartaView contributors");
  $("attribution").textContent = parts.join(" · ");
}

/* ------------------------------------------------------------------ */
/* 雷达                                                                */
/* ------------------------------------------------------------------ */
function radarTileUrl(frame) {
  return `${state.radar.host}${frame.path}/256/{z}/{x}/{y}/2/1_1.png`;
}

async function loadRadarMeta() {
  if (state.radar.meta) return state.radar.meta;
  const meta = await getJSON("/api/v1/radar");
  state.radar.meta = meta;
  state.radar.host = meta.host;
  state.radar.frames = meta.frames || [];
  const lastPast = state.radar.frames.reduce(
    (acc, frame, index) => (frame.kind === "past" ? index : acc),
    0
  );
  state.radar.index = lastPast;
  const range = $("radar-range");
  range.max = String(Math.max(0, state.radar.frames.length - 1));
  range.value = String(state.radar.index);
  return meta;
}

async function toggleRadar(force) {
  const next = typeof force === "boolean" ? force : !state.radar.enabled;
  const item = document.querySelector('[data-id="radar"]');
  if (!next) {
    state.radar.enabled = false;
    state.weatherActive.delete("radar");
    stopRadar();
    $("timeline").classList.add("hidden");
    item?.classList.remove("active");
    await state.map.setRadarVisible(false);
    updateAttribution();
    syncUrl();
    return;
  }

  try {
    await loadRadarMeta();
  } catch (error) {
    toast("雷达数据加载失败，请稍后再试");
    console.error(error);
    return;
  }
  if (!state.radar.frames.length) {
    toast("当前没有可用的雷达帧");
    return;
  }
  state.radar.enabled = true;
  state.weatherActive.add("radar");
  item?.classList.add("active");
  $("timeline").classList.remove("hidden");
  applyRadarFrame(state.radar.index);
  await state.map.setRadarVisible(
    true,
    radarTileUrl(state.radar.frames[state.radar.index]),
    state.opacity
  );
  updateRadarStatus();
  updateAttribution();
  syncUrl();
}

function updateRadarStatus() {
  const frames = state.radar.frames;
  const past = frames.filter((f) => f.kind === "past").length;
  const now = frames.length - past;
  const status = $("radar-status");
  if (status) {
    status.textContent = `共 ${frames.length} 帧 · 历史 ${past} 帧 + 预报 ${now} 帧`;
  }
}

function applyRadarFrame(index) {
  const frames = state.radar.frames;
  if (!frames.length) return;
  const safe = Math.max(0, Math.min(index, frames.length - 1));
  state.radar.index = safe;
  const frame = frames[safe];
  $("radar-range").value = String(safe);
  const time = new Date(frame.time * 1000).toLocaleTimeString("zh-CN", {
    hour: "2-digit",
    minute: "2-digit",
  });
  $("radar-time").textContent = time;
  $("radar-mode").textContent = frame.kind === "nowcast" ? "短临预报" : "历史回波";
  state.map.setRadarFrame(radarTileUrl(frame));
}

function speedMs() {
  return { slow: 900, normal: 550, fast: 300 }[state.speed] || 550;
}

function startRadar() {
  if (!state.radar.enabled || state.radar.playing) return;
  state.radar.playing = true;
  $("radar-play").textContent = "⏸";
  state.radar.timer = setInterval(() => {
    const next = (state.radar.index + 1) % state.radar.frames.length;
    applyRadarFrame(next);
  }, speedMs());
}

function stopRadar() {
  state.radar.playing = false;
  $("radar-play").textContent = "▶";
  if (state.radar.timer) {
    clearInterval(state.radar.timer);
    state.radar.timer = null;
  }
}

/* ------------------------------------------------------------------ */
/* 天气                                                                */
/* ------------------------------------------------------------------ */
async function loadPlace(lat, lon, hintName = "") {
  hideWonder();
  const requestId = ++state.requestId;
  state.selected = { lat, lon };
  state.weatherLabel = hintName || "";
  state.placeHint = hintName || "";
  const card = $("weather-card");
  card.classList.remove("hidden");
  card.setAttribute("aria-busy", "true");
  $("wx-place").textContent = hintName || "正在定位…";
  $("wx-sub").textContent = "正在获取地点信息…";
  $("place-kind").textContent = "—";
  $("place-coords").textContent = `${lat.toFixed(4)}, ${lon.toFixed(4)}`;
  $("city-card").classList.add("hidden");

  const params = new URLSearchParams({
    lat: lat.toFixed(4),
    lon: lon.toFixed(4),
    units: state.units,
    include_city: "0",
  });
  if (hintName) params.set("name", hintName);

  try {
    const data = await getJSON(`/api/v1/place?${params}`);
    if (requestId !== state.requestId) return;
    state.weather = data.weather;
    renderPlace(data, hintName);
    if (!data.city && data.city_name) {
      void loadCity(data.city_name, lat, lon, data.location?.country || "", requestId);
    }
  } catch (error) {
    if (requestId === state.requestId) {
      $("wx-sub").textContent = "地点信息加载失败";
      toast("地点信息暂时不可用");
    }
    console.error(error);
  } finally {
    if (requestId === state.requestId) {
      card.removeAttribute("aria-busy");
    }
  }
}

function renderPlace(data, hintName = "") {
  const location = data.location || {};
  const lat = Number(location.lat ?? state.selected?.lat ?? 0);
  const lon = Number(location.lon ?? state.selected?.lon ?? 0);
  const name = location.name || hintName || `${lat.toFixed(3)}, ${lon.toFixed(3)}`;
  const admin = [location.city, location.state, location.country]
    .filter((value, index, values) => value && values.indexOf(value) === index)
    .join(" · ");
  state.weatherLabel = location.label || name;
  state.placeHint = location.city || hintName || "";
  $("wx-place").textContent = name;
  $("wx-sub").textContent = admin || location.label || "—";
  $("place-kind").textContent = location.type || "地点";
  $("place-coords").textContent = formatCoords(lat, lon);
  renderCity(data.city);
  if (data.weather) {
    renderWeather(data.weather);
  } else {
    renderWeatherUnavailable();
  }
}

async function loadCity(name, lat, lon, country, requestId) {
  try {
    const params = new URLSearchParams({
      name,
      lat: lat.toFixed(4),
      lon: lon.toFixed(4),
    });
    if (country) params.set("country", country);
    const data = await getJSON(`/api/v1/city?${params}`);
    if (requestId !== state.requestId) return;
    renderCity(data.city);
  } catch (error) {
    console.error(error);
  }
}

function renderWeatherUnavailable() {
  $("wx-temp").textContent = "--";
  $("wx-desc").textContent = "天气暂不可用";
  $("wx-range").textContent = "稍后可点击刷新重试";
  for (const id of ["wx-feels", "wx-humidity", "wx-wind", "wx-precip", "wx-tz"]) {
    $(id).textContent = "—";
  }
  $("wx-hourly").replaceChildren();
  $("wx-daily").replaceChildren();
  $("wx-icon").replaceChildren();
}

function cityImageSrc(url) {
  return `/api/v1/city/image?url=${encodeURIComponent(url)}`;
}

function renderCity(city) {
  const card = $("city-card");
  if (!city || !city.found) {
    card.classList.add("hidden");
    return;
  }
  card.classList.remove("hidden");
  $("city-title").textContent = city.title || "—";
  $("city-desc").textContent = city.description || "";
  $("city-extract").textContent = city.extract || "";
  const initial = $("city-initial");
  initial.textContent = (city.title || "城").slice(0, 1);
  initial.hidden = false;

  const image = $("city-image");
  const imageLink = $("city-image-link");
  const sources = [
    { url: city.image_url, page: city.image_page },
    { url: city.image_fallback, page: city.image_fallback_page },
  ].filter((item) => item.url);
  let sourceIndex = 0;

  image.hidden = true;
  image.removeAttribute("src");
  image.alt = city.title || "城市图片";
  imageLink.hidden = true;

  const showPlaceholder = () => {
    image.hidden = true;
    initial.hidden = false;
    imageLink.hidden = true;
  };

  const loadImage = () => {
    const source = sources[sourceIndex];
    if (!source) {
      showPlaceholder();
      return;
    }
    image.hidden = true;
    imageLink.hidden = true;
    image.src = cityImageSrc(source.url);
  };

  image.onload = () => {
    const source = sources[sourceIndex];
    image.hidden = false;
    initial.hidden = true;
    if (source?.page) {
      imageLink.href = source.page;
      imageLink.hidden = false;
    }
  };
  image.onerror = () => {
    sourceIndex += 1;
    if (sources[sourceIndex]) loadImage();
    else showPlaceholder();
  };
  if (sources.length) loadImage();
  else showPlaceholder();

  const facts = $("city-facts");
  facts.replaceChildren();
  for (const fact of city.facts || []) {
    const item = document.createElement("div");
    item.className = "city-fact";
    const label = document.createElement("span");
    label.textContent = fact.label;
    const value = document.createElement("strong");
    value.textContent = fact.value;
    value.title = fact.value;
    item.append(label, value);
    facts.append(item);
  }

  const link = $("city-link");
  if (city.url) {
    link.href = city.url;
    link.textContent = `${city.link_label || "查看百科"} ↗`;
    link.hidden = false;
  } else {
    link.hidden = true;
  }
  $("city-source").textContent = city.source || "Wikidata";
}

function roundTemp(value) {
  return value === null || value === undefined ? "—" : `${Math.round(value)}°`;
}

function renderWeather(data) {
  const current = data.current || {};
  const units = data.units || {};
  const today = (data.daily || [])[0] || {};
  $("wx-icon").innerHTML = iconSvg(current.icon, current.is_day);
  $("wx-temp").textContent = current.temp === null ? "--" : Math.round(current.temp);
  $("wx-unit").textContent = units.temperature || "°C";
  $("wx-desc").textContent = current.label || "—";
  $("wx-range").textContent =
    `最高 ${roundTemp(today.temp_max)} / 最低 ${roundTemp(today.temp_min)}`;
  $("wx-feels").textContent = `${roundTemp(current.feels)}`;
  $("wx-humidity").textContent = current.humidity === null ? "—" : `${current.humidity}%`;
  $("wx-wind").textContent =
    `${current.wind_dir || ""} ${Math.round(current.wind || 0)} ${units.wind || ""}`.trim();
  $("wx-precip").textContent = `${current.precip ?? 0} ${units.precipitation || "mm"}`;
  $("wx-tz").textContent = data.location?.timezone_abbreviation || "";

  renderHourly(data.hourly || []);
  renderDaily(data.daily || []);
}

function renderHourly(hours) {
  const container = $("wx-hourly");
  container.replaceChildren();
  for (const hour of hours.slice(0, 24)) {
    const item = document.createElement("div");
    item.className = "hour-item";
    const time = document.createElement("span");
    time.className = "t";
    time.textContent = (hour.time || "").slice(11, 16);
    const icon = document.createElement("span");
    icon.className = "i";
    icon.innerHTML = iconSvg(hour.icon, true);
    const temp = document.createElement("span");
    temp.className = "v";
    temp.textContent = roundTemp(hour.temp);
    const precip = document.createElement("span");
    precip.className = "p";
    precip.textContent = hour.precip_prob ? `${hour.precip_prob}%` : "";
    item.append(time, icon, temp, precip);
    container.append(item);
  }
}

function formatDay(iso) {
  if (!iso) return "—";
  const date = new Date(`${iso}T00:00:00`);
  const today = new Date();
  if (date.toDateString() === today.toDateString()) return "今天";
  return date.toLocaleDateString("zh-CN", { weekday: "short" });
}

function renderDaily(days) {
  const container = $("wx-daily");
  container.replaceChildren();
  for (const day of days.slice(0, 7)) {
    const row = document.createElement("div");
    row.className = "day-row";
    const name = document.createElement("span");
    name.className = "d";
    name.textContent = formatDay(day.date);
    const icon = document.createElement("span");
    icon.className = "i";
    icon.innerHTML = iconSvg(day.icon, true);
    const rain = document.createElement("span");
    rain.className = "r";
    rain.textContent = day.precip_prob ? `${day.precip_prob}%` : "";
    const temps = document.createElement("span");
    temps.className = "temps";
    const high = document.createElement("b");
    high.textContent = roundTemp(day.temp_max);
    const low = document.createElement("span");
    low.textContent = roundTemp(day.temp_min);
    temps.append(high, low);
    row.append(name, icon, rain, temps);
    container.append(row);
  }
}

/* ------------------------------------------------------------------ */
/* 搜索                                                                */
/* ------------------------------------------------------------------ */
let searchTimer = null;
let searchResults = [];
let searchActive = -1;

async function doSearch(query, autoSelect) {
  if (!query.trim()) return;
  try {
    const data = await getJSON(`/api/v1/search?q=${encodeURIComponent(query.trim())}`);
    searchResults = data.results || [];
    searchActive = -1;
    renderSearchResults(searchResults);
    if (autoSelect && searchResults.length) selectSearchResult(searchResults[0]);
  } catch (error) {
    toast("搜索失败，请稍后重试");
    console.error(error);
  }
}

function renderSearchResults(results) {
  const container = $("search-results");
  container.replaceChildren();
  if (!results.length) {
    container.classList.add("hidden");
    return;
  }
  results.forEach((result, index) => {
    const item = document.createElement("div");
    item.className = "search-item";
    item.dataset.index = String(index);
    item.setAttribute("role", "option");
    const pin = document.createElement("div");
    pin.className = "pin";
    pin.textContent = "⌖";
    const text = document.createElement("div");
    text.className = "txt";
    const title = document.createElement("strong");
    title.textContent = result.name || "未命名地点";
    const meta = document.createElement("span");
    meta.textContent =
      [result.state, result.country].filter(Boolean).join(" · ") || result.label || "";
    text.append(title, meta);
    const badge = document.createElement("span");
    badge.className = "badge";
    badge.textContent = result.type || "地点";
    item.append(pin, text, badge);
    item.addEventListener("click", () => selectSearchResult(result));
    container.append(item);
  });
  container.classList.remove("hidden");
}

function highlightSearch(index) {
  const items = $$("#search-results .search-item");
  items.forEach((item, i) => item.classList.toggle("active", i === index));
  searchActive = index;
}

function hideSearch() {
  $("search-results").classList.add("hidden");
  searchResults = [];
  searchActive = -1;
}

function selectSearchResult(result) {
  hideSearch();
  $("search-input").value = result.name || "";
  state.pendingTarget = { lat: result.lat, lon: result.lon, at: Date.now() };
  state.map.setMarker(result.lat, result.lon);
  const zoom = result.type === "country" ? 5 : 10;
  state.map.flyTo(result.lat, result.lon, zoom);
  loadPlace(result.lat, result.lon, result.name || result.label || "");
}

/* ------------------------------------------------------------------ */
/* 地图事件                                                            */
/* ------------------------------------------------------------------ */
function wonderGeoJSON(items) {
  return {
    type: "FeatureCollection",
    features: items
      .filter((item) => item.lat !== null && item.lon !== null)
      .map((item) => ({
        type: "Feature",
        geometry: { type: "Point", coordinates: [item.lon, item.lat] },
        properties: {
          id: item.id,
          name: item.name,
          category: item.category,
          categoryLabel: item.categoryLabel,
          group: item.group,
          groupLabel: item.groupLabel,
          type: item.type,
          location: item.location,
        },
      })),
  };
}

function setWondersVisible(enabled) {
  state.wondersVisible = enabled;
  store.set("wonders", enabled);
  state.map.setWondersVisible(enabled);
  $("wonders-toggle").checked = enabled;
  $("wonders-btn").classList.toggle("active", enabled);
  syncToolbar();
}

async function initWonders() {
  try {
    const data = await getJSON("/static/data/wonders.json");
    state.wonders = Array.isArray(data.items) ? data.items : [];
    await state.map.loadWonders(wonderGeoJSON(state.wonders));
    setWondersVisible(state.wondersVisible);
    $("wonders-count").textContent = `${data.mapped ?? state.wonders.length} 个点`;
  } catch (error) {
    console.error(error);
    $("wonders-count").textContent = "加载失败";
  }
}

function openWonderById(id) {
  const wonder = state.wonders.find((item) => item.id === id);
  if (wonder) openWonder(wonder);
}

function openWonder(wonder) {
  hideWeather();
  state.map.clearSelectedBasins();
  const requestId = ++state.wonderRequestId;
  state.wonderId = wonder.id;
  const panel = $("wonder-panel");
  panel.classList.remove("hidden", "natural", "manmade");
  panel.classList.add(wonder.category);
  $("wonder-badge").textContent = wonder.badge || wonder.categoryLabel;
  $("wonder-kicker").textContent = wonder.kicker || `${wonder.categoryLabel} · 世界奇观`;
  $("wonder-title").textContent = wonder.name;
  $("wonder-sub").textContent =
    wonder.subtitle || [wonder.nameEn, wonder.type, wonder.location].filter(Boolean).join(" · ");
  $("wonder-desc").textContent = wonder.description || "暂无简介。";
  $("wonder-mark").textContent = wonder.mark || (wonder.category === "natural" ? "▲" : "◆");
  $("wonder-source").textContent = wonder.sourceText || "数据：世界奇观清单 2026-11-29";
  $("wonder-image-link").hidden = true;

  const facts = $("wonder-facts");
  facts.replaceChildren();
  const entries = wonder.facts || [
    ["类别", wonder.categoryLabel],
    ["细分", wonder.groupLabel],
    ["类型", wonder.type],
    ["地点", wonder.location],
    ["坐标", formatCoords(wonder.lat, wonder.lon)],
  ];
  for (const [label, value] of entries) {
    const item = document.createElement("div");
    item.className = "wonder-fact";
    const key = document.createElement("span");
    key.textContent = label;
    const text = document.createElement("strong");
    text.textContent = value;
    text.title = value;
    item.append(key, text);
    facts.append(item);
  }

  const image = $("wonder-image");
  const fallback = $("wonder-hero-fallback");
  const imageLink = $("wonder-image-link");
  image.hidden = true;
  image.removeAttribute("src");
  image.alt = wonder.name;
  fallback.hidden = false;
  imageLink.hidden = true;

  if (wonder.imageUrl) {
    image.onload = () => {
      image.hidden = false;
      fallback.hidden = true;
      if (wonder.imagePage) {
        imageLink.href = wonder.imagePage;
        imageLink.hidden = false;
      }
      $("wonder-source").textContent =
        `${wonder.sourceText || "数据：世界奇观清单"} · 图片：Wikimedia Commons`;
    };
    image.onerror = () => {
      image.hidden = true;
      fallback.hidden = false;
      imageLink.hidden = true;
    };
    image.src = cityImageSrc(wonder.imageUrl);
    return;
  }

  const params = new URLSearchParams({
    name: wonder.imageQuery || wonder.name,
    lat: Number(wonder.lat).toFixed(4),
    lon: Number(wonder.lon).toFixed(4),
  });
  void (async () => {
    try {
      const data = await getJSON(`/api/v1/city?${params}`);
      if (requestId !== state.wonderRequestId) return;
      const media = data.city;
      if (!media) return;
      const sources = [
        { url: media.image_url, page: media.image_page },
        { url: media.image_fallback, page: media.image_fallback_page },
      ].filter((item) => item.url);
      let index = 0;
      image.onload = () => {
        const source = sources[index];
        image.hidden = false;
        fallback.hidden = true;
        if (source?.page) {
          imageLink.href = source.page;
          imageLink.hidden = false;
        }
        $("wonder-source").textContent =
          `${wonder.sourceText || "数据：世界奇观清单"} · 图片：${media.source || "网络百科"}`;
      };
      image.onerror = () => {
        index += 1;
        if (sources[index]) {
          image.src = cityImageSrc(sources[index].url);
        } else {
          image.hidden = true;
          fallback.hidden = false;
          imageLink.hidden = true;
        }
      };
      if (sources.length) image.src = cityImageSrc(sources[0].url);
    } catch (error) {
      console.error(error);
    }
  })();
}

function hideWonder() {
  state.map.clearSelectedBasins();
  ++state.wonderRequestId;
  state.wonderId = null;
  const panel = $("wonder-panel");
  panel.classList.add("hidden");
  $("wonder-image").hidden = true;
  $("wonder-image").removeAttribute("src");
  $("wonder-hero-fallback").hidden = false;
  $("wonder-image-link").hidden = true;
}

function handleMapClick(lngLat, cityHint = null) {
  if (Date.now() - state.svGuard < 350) return;
  if (state.measure?.active) {
    state.measure.addPoint(lngLat);
    return;
  }
  hideWonder();
  state.map.setMarker(lngLat.lat, lngLat.lng);
  state.weatherLabel = "";
  loadPlace(lngLat.lat, lngLat.lng, cityHint?.name || "");
}

function handleMoveEnd(center, zoom) {
  updateStatus();
  store.set("view", { lat: center.lat, lon: center.lng, zoom });
  if (state.streetview) {
    clearTimeout(state.svTimer);
    state.svTimer = setTimeout(() => refreshStreetview(), 350);
  }
  clearTimeout(state.shareTimer);
  state.shareTimer = setTimeout(syncUrl, 240);
  const freshTarget = Boolean(state.pendingTarget && Date.now() - state.pendingTarget.at < 4000);
  state.pendingTarget = null;
  if (!freshTarget) {
    state.bookmarks?.recordVisit(center.lat, center.lng, zoom);
  }
  try {
    state.prefetch?.schedule(state.map.getBounds(), zoom);
  } catch {
    /* 地图尚未就绪时忽略 */
  }
}

function handleMouseMove(lngLat) {
  if (state._coordFrame) return;
  state._coordFrame = requestAnimationFrame(() => {
    state._coordFrame = null;
    $("status-coords").textContent = formatCoords(lngLat.lat, lngLat.lng);
  });
}

function formatCoords(lat, lon) {
  if (state.coordFormat === "dms") {
    return `${dmsPart(lat, "lat")}, ${dmsPart(lon, "lon")}`;
  }
  if (state.coordFormat === "dm") {
    return `${dmPart(lat, "lat")}, ${dmPart(lon, "lon")}`;
  }
  return `${Math.abs(lat).toFixed(4)}°${lat >= 0 ? "N" : "S"}, ${Math.abs(lon).toFixed(4)}°${lon >= 0 ? "E" : "W"}`;
}

function dmsPart(value, axis) {
  const hemisphere = axis === "lat" ? (value >= 0 ? "N" : "S") : value >= 0 ? "E" : "W";
  const abs = Math.abs(value);
  let degrees = Math.floor(abs);
  const minutesFloat = (abs - degrees) * 60;
  let minutes = Math.floor(minutesFloat);
  let seconds = Math.round((minutesFloat - minutes) * 60);
  if (seconds === 60) {
    seconds = 0;
    minutes += 1;
  }
  if (minutes === 60) {
    minutes = 0;
    degrees += 1;
  }
  return `${degrees}°${String(minutes).padStart(2, "0")}′${String(seconds).padStart(2, "0")}″${hemisphere}`;
}

function dmPart(value, axis) {
  const hemisphere = axis === "lat" ? (value >= 0 ? "N" : "S") : value >= 0 ? "E" : "W";
  const abs = Math.abs(value);
  let degrees = Math.floor(abs);
  let minutes = (abs - degrees) * 60;
  if (minutes >= 60) {
    degrees += 1;
    minutes -= 60;
  }
  return `${degrees}°${minutes.toFixed(3)}′${hemisphere}`;
}

function updateStatus() {
  if (!state.map) return;
  const center = state.map.getCenter();
  $("status-coords").textContent = formatCoords(center.lat, center.lon);
  $("status-zoom").textContent = `z ${state.map.getZoom().toFixed(1)}`;
  const base = state.sources.find((s) => s.id === state.base);
  const extraCount = state.composite ? state.baseExtras.size : 0;
  $("status-source").textContent = base ? `${base.name}${extraCount ? ` +${extraCount}` : ""}` : "";
}

function scheduleHealthCheck(delay = 800) {
  const started = Date.now();
  const check = () => {
    const map = state.map?.map;
    const loaded = map && typeof map.areTilesLoaded === "function" ? map.areTilesLoaded() : true;
    if (loaded || Date.now() - started > 8000) {
      loadHealth({ silent: true });
      return;
    }
    setTimeout(check, 400);
  };
  setTimeout(check, delay);
}

async function loadHealth({ silent = false } = {}) {
  if (!state.healthPanel) return;
  await state.healthPanel.refresh({ silent });
  updateHealthBadge();
}

function updateHealthBadge() {
  const el = $("status-health");
  const summary = state.healthPanel?.summary();
  if (!summary) {
    el.className = "health bad";
    el.innerHTML = "<i></i>健康检查失败";
    return;
  }
  el.className = `health ${summary.ok === summary.total ? "ok" : summary.ok > 0 ? "" : "bad"}`;
  el.innerHTML = `<i></i>${summary.ok}/${summary.total} 源可用`;
  el.title = "点击查看数据源健康状态";
}

/* ------------------------------------------------------------------ */
/* 设置与主题                                                          */
/* ------------------------------------------------------------------ */
function applyTheme(theme) {
  state.theme = theme;
  document.documentElement.dataset.theme = theme;
  const select = $("theme-select");
  if (select) select.value = theme;
  store.set("theme", theme);
  state.amap?.setTheme(theme);
}

function syncUnitButtons() {
  $$("[data-unit]").forEach((button) => {
    button.classList.toggle("active", button.dataset.unit === state.units);
  });
}

function setUnits(units) {
  state.units = units;
  store.set("units", units);
  syncUnitButtons();
  state.overlays?.setUnits(units);
  renderLegend();
  if (state.selected && !$("weather-card").classList.contains("hidden")) {
    loadPlace(state.selected.lat, state.selected.lon, state.placeHint);
  }
}

async function loadStats() {
  const info = $("cache-info");
  info.textContent = "正在读取…";
  try {
    const [data, stats] = await Promise.all([
      getJSON("/api/v1/cache"),
      getJSON("/api/v1/stats").catch(() => null),
    ]);
    renderCachePanel(data);
    renderPerformance(stats);
  } catch (error) {
    info.textContent = "缓存信息读取失败";
    console.error(error);
  }
}

function renderPerformance(stats) {
  const el = $("perf-info");
  if (!el) return;
  const tiles = stats?.tiles || {};
  const parts = [];
  if (state.perf.mapReadyMs != null) parts.push(`首屏地图 ${state.perf.mapReadyMs} ms`);
  if (tiles.hot_avg_ms != null) parts.push(`热瓦片 ${Math.round(tiles.hot_avg_ms)} ms`);
  if (tiles.hit_rate != null) parts.push(`命中率 ${Math.round(tiles.hit_rate * 100)}%`);
  if (tiles.upstream_avg_ms != null) parts.push(`上游 ${Math.round(tiles.upstream_avg_ms)} ms`);
  if (tiles.prefetch_ok) parts.push(`预取 ${tiles.prefetch_ok} 张`);
  el.textContent = parts.length ? `性能：${parts.join(" · ")}` : "性能：暂无样本";
}

function renderCachePanel(data) {
  $("cache-info").textContent =
    `${data.total_tiles || 0} 张 · ${formatBytes(data.total_disk_bytes || 0)}` +
    ` / 预算 ${data.budget_mb || 0} MB`;
  $("cache-budget").value = String(data.budget_mb || 0);
  $("cache-dir").textContent = `数据目录：${data.data_dir || "—"}`;

  const list = $("cache-list");
  list.replaceChildren();
  const entries = data.sources || [];
  if (!entries.length) {
    const empty = document.createElement("p");
    empty.className = "hint";
    empty.textContent = "还没有缓存任何瓦片。";
    list.append(empty);
    return;
  }
  const max = Math.max(...entries.map((entry) => entry.disk_bytes || 0), 1);
  for (const entry of entries.slice(0, 40)) {
    const row = document.createElement("div");
    row.className = "cache-row";
    const head = document.createElement("div");
    head.className = "cache-row-head";
    const name = document.createElement("strong");
    name.textContent = entry.key;
    const size = document.createElement("span");
    size.textContent = `${entry.tiles} 张 · ${formatBytes(entry.disk_bytes)}`;
    const clear = document.createElement("button");
    clear.type = "button";
    clear.className = "ghost-btn tiny danger";
    clear.dataset.clear = entry.key;
    clear.textContent = "清空";
    head.append(name, size, clear);
    const bar = document.createElement("div");
    bar.className = "cache-bar";
    const fill = document.createElement("i");
    fill.style.width = `${Math.max(2, (entry.disk_bytes / max) * 100)}%`;
    bar.append(fill);
    row.append(head, bar);
    list.append(row);
  }
  if (entries.length > 40) {
    const more = document.createElement("p");
    more.className = "hint";
    more.textContent = `另有 ${entries.length - 40} 个缓存文件未列出。`;
    list.append(more);
  }
}

async function applyCacheBudget() {
  const mb = Math.round(Number($("cache-budget").value));
  if (!Number.isFinite(mb) || mb < 64) {
    toast("缓存预算至少 64 MB");
    return;
  }
  try {
    await sendJSON("/api/v1/cache/budget", "PUT", { mb });
    toast(`缓存预算已设为 ${mb} MB`);
    await loadStats();
  } catch (error) {
    toast(`保存失败：${error.message}`);
  }
}

async function openCacheDir() {
  try {
    const data = await sendJSON("/api/v1/cache/open", "POST");
    toast(`已打开 ${data.path}`);
  } catch (error) {
    toast(`无法打开目录：${error.message}`);
  }
}

async function clearCache(key) {
  if (window.confirm && !window.confirm(`清空缓存 ${key}？`)) return;
  try {
    const data = await sendJSON(`/api/v1/cache/${encodeURIComponent(key)}`, "DELETE");
    toast(`已释放 ${formatBytes(data.freed_bytes)}`);
    await loadStats();
  } catch (error) {
    toast(`清空失败：${error.message}`);
  }
}

async function clearAllCache() {
  if (window.confirm && !window.confirm("清空全部瓦片缓存？")) return;
  try {
    const data = await sendJSON("/api/v1/cache", "DELETE");
    toast(`已释放 ${formatBytes(data.freed_bytes)}`);
    await loadStats();
  } catch (error) {
    toast(`清空失败：${error.message}`);
  }
}

function formatBytes(bytes) {
  if (!bytes) return "0 B";
  const units = ["B", "KB", "MB", "GB"];
  let value = bytes;
  let index = 0;
  while (value >= 1024 && index < units.length - 1) {
    value /= 1024;
    index += 1;
  }
  return `${value.toFixed(index === 0 ? 0 : 1)} ${units[index]}`;
}

function openSettings() {
  $("settings-modal").classList.remove("hidden");
  $("theme-select").value = state.theme;

  $("speed-select").value = state.speed;
  loadStats();
}

function closeSettings() {
  $("settings-modal").classList.add("hidden");
}

/* ------------------------------------------------------------------ */
/* 杂项                                                                */
/* ------------------------------------------------------------------ */
function toast(message) {
  const el = $("toast");
  el.textContent = message;
  el.classList.remove("hidden");
  clearTimeout(toast._timer);
  toast._timer = setTimeout(() => el.classList.add("hidden"), 3200);
}

let landPromise = null;
let citiesPromise = null;

function loadLand() {
  if (!landPromise) {
    landPromise = fetchJSONWithTimeout("/static/data/land.geojson").catch((error) => {
      landPromise = null;
      throw error;
    });
  }
  return landPromise;
}

function loadCities() {
  if (!citiesPromise) {
    citiesPromise = fetchJSONWithTimeout("/static/data/cities.json").catch((error) => {
      citiesPromise = null;
      throw error;
    });
  }
  return citiesPromise;
}

function pointInRing(lon, lat, ring) {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i, i += 1) {
    const [xi, yi] = ring[i];
    const [xj, yj] = ring[j];
    if (yi > lat !== yj > lat && lon < ((xj - xi) * (lat - yi)) / (yj - yi) + xi) {
      inside = !inside;
    }
  }
  return inside;
}

function pointInPolygon(lon, lat, polygon) {
  if (!pointInRing(lon, lat, polygon[0])) return false;
  for (let i = 1; i < polygon.length; i += 1) {
    if (pointInRing(lon, lat, polygon[i])) return false;
  }
  return true;
}

function pointInGeometry(lon, lat, geometry) {
  if (geometry.type === "Polygon") return pointInPolygon(lon, lat, geometry.coordinates);
  if (geometry.type === "MultiPolygon") {
    return geometry.coordinates.some((polygon) => pointInPolygon(lon, lat, polygon));
  }
  return false;
}

async function randomLand() {
  const data = await loadLand();
  for (let attempt = 0; attempt < 400; attempt += 1) {
    const lat = -58 + Math.random() * 140;
    const lon = -180 + Math.random() * 360;
    if (data.features.some((feature) => pointInGeometry(lon, lat, feature.geometry))) {
      return { lat, lon, zoom: 5 };
    }
  }
  return null;
}

async function randomCity() {
  const cities = await loadCities();
  if (!cities.length) return null;
  const city = cities[Math.floor(Math.random() * cities.length)];
  return { lat: city.lat, lon: city.lon, zoom: 9, name: city.name };
}

async function randomPlace() {
  const map = await waitForMap();
  await Promise.race([map.ready, new Promise((resolve) => setTimeout(resolve, 4000))]);
  let target = null;
  if (state.randomMode === "city") {
    try {
      target = await randomCity();
    } catch (error) {
      toast(
        error?.name === "AbortError"
          ? "城市数据加载超时，改为随机任意地点"
          : "城市数据加载失败，改为随机任意地点"
      );
    }
  } else if (state.randomMode === "land") {
    try {
      target = await randomLand();
    } catch (error) {
      toast(
        error?.name === "AbortError"
          ? "陆地数据加载超时，改为随机任意地点"
          : "陆地数据加载失败，改为随机任意地点"
      );
    }
  }
  if (!target) {
    target = { lat: -55 + Math.random() * 125, lon: -180 + Math.random() * 360, zoom: 5 };
  }
  state.weatherLabel = target.name || "";
  map.setMarker(target.lat, target.lon);
  map.flyTo(target.lat, target.lon, target.zoom || 5);
  loadPlace(target.lat, target.lon, target.name || "");
}

async function getJSON(url) {
  const response = await fetch(url);
  if (!response.ok) {
    let message = `HTTP ${response.status}`;
    try {
      const body = await response.json();
      message = body.detail || body.message || message;
    } catch {
      /* 忽略非 JSON 错误体 */
    }
    throw new Error(message);
  }
  return response.json();
}

async function sendJSON(url, method, body) {
  const response = await fetch(url, {
    method,
    headers: body ? { "Content-Type": "application/json" } : undefined,
    body: body ? JSON.stringify(body) : undefined,
  });
  if (!response.ok) {
    let message = `HTTP ${response.status}`;
    try {
      const payload = await response.json();
      message = payload.detail || payload.message || message;
    } catch {
      /* 忽略非 JSON 错误体 */
    }
    throw new Error(message);
  }
  return response.status === 204 ? null : response.json();
}

/* ------------------------------------------------------------------ */
/* 事件绑定                                                            */
/* ------------------------------------------------------------------ */
function bindStaticUI() {
  bindRandomControls();

  $("search-form").addEventListener("submit", (event) => {
    event.preventDefault();
    const query = $("search-input").value;
    if (query.trim()) doSearch(query, true);
  });

  $("search-input").addEventListener("input", (event) => {
    const query = event.target.value.trim();
    clearTimeout(searchTimer);
    if (query.length < 2) {
      hideSearch();
      return;
    }
    searchTimer = setTimeout(() => doSearch(query, false), 320);
  });

  $("search-input").addEventListener("keydown", (event) => {
    if (event.key === "ArrowDown") {
      event.preventDefault();
      if (searchResults.length) highlightSearch((searchActive + 1) % searchResults.length);
    } else if (event.key === "ArrowUp") {
      event.preventDefault();
      if (searchResults.length) {
        highlightSearch((searchActive - 1 + searchResults.length) % searchResults.length);
      }
    } else if (event.key === "Enter") {
      event.preventDefault();
      if (searchActive >= 0 && searchResults[searchActive]) {
        selectSearchResult(searchResults[searchActive]);
      } else if (searchResults.length) {
        selectSearchResult(searchResults[0]);
      } else {
        doSearch(event.target.value, true);
      }
    } else if (event.key === "Escape") {
      hideSearch();
    }
  });

  document.addEventListener("click", (event) => {
    if (!event.target.closest(".search-wrap")) hideSearch();
  });

  $$("[data-unit]").forEach((button) => {
    button.addEventListener("click", () => setUnits(button.dataset.unit));
  });

  $("labels-btn").addEventListener("click", () => {
    state.labels = !state.labels;
    store.set("labels", state.labels);
    state.map.setLabels(state.labels);
    syncToolbar();
    updateAttribution();
  });
  $("weather-inspect-btn").addEventListener("click", () => {
    state.weatherInspect = !state.weatherInspect;
    syncToolbar();
    const center = state.map.map.getCenter();
    void loadPlace(center.lat, center.lng);
  });
  $("wx-close").addEventListener("click", hideWeather);
  $("place-copy").addEventListener("click", async () => {
    if (!state.selected) return;
    const text = `${state.selected.lat.toFixed(5)}, ${state.selected.lon.toFixed(5)}`;
    try {
      await navigator.clipboard.writeText(text);
      toast("坐标已复制");
    } catch {
      toast(text);
    }
  });
  $("sv-close").addEventListener("click", closeStreetview);
  $("sv-prev").addEventListener("click", () => stepStreetview(-1));
  $("sv-next").addEventListener("click", () => stepStreetview(1));
  $("streetview-modal").addEventListener("click", (event) => {
    if (event.target === $("streetview-modal")) closeStreetview();
  });

  $("theme-btn").addEventListener("click", () => {
    applyTheme(state.theme === "light" ? "dark" : "light");
  });

  $("settings-btn").addEventListener("click", openSettings);
  $("settings-close").addEventListener("click", closeSettings);
  $("settings-modal").addEventListener("click", (event) => {
    if (event.target === $("settings-modal")) closeSettings();
  });
  $("theme-select").addEventListener("change", (event) => applyTheme(event.target.value));
  $("speed-select").addEventListener("change", (event) => {
    state.speed = event.target.value;
    store.set("speed", state.speed);
    if (state.radar.playing) {
      stopRadar();
      startRadar();
    }
  });
  $("cache-refresh").addEventListener("click", loadStats);
  $("cache-apply").addEventListener("click", applyCacheBudget);
  $("cache-open").addEventListener("click", openCacheDir);
  $("cache-clear").addEventListener("click", clearAllCache);
  $("cache-list").addEventListener("click", (event) => {
    const button = event.target.closest("[data-clear]");
    if (button) clearCache(button.dataset.clear);
  });
  $("wx-refresh").addEventListener("click", () => {
    if (state.selected) {
      loadPlace(state.selected.lat, state.selected.lon, state.placeHint);
    }
  });

  $("layers-btn").addEventListener("click", () => {
    const open = $("layer-panel").classList.toggle("open");
    $("layers-btn").setAttribute("aria-expanded", String(open));
    if (open) {
      state.bookmarks?.close();
      closeExportPanel();
      closeNaturePanel();
    }
  });
  $("close-layers").addEventListener("click", () => {
    $("layer-panel").classList.remove("open");
    $("layers-btn").setAttribute("aria-expanded", "false");
  });

  $("composite-toggle").addEventListener("change", (event) => {
    state.composite = event.target.checked;
    store.set("composite", state.composite);
    if (state.composite) toggleCompare(false);
    if (!state.composite) {
      state.baseExtras.clear();
      store.set("baseExtras", []);
    }
    applyComposite();
    renderBaseList();
    updateStatus();
    updateAttribution();
    syncUrl();
  });

  $("composite-opacity").addEventListener("input", (event) => {
    const value = Number(event.target.value) / 100;
    state.compositeOpacity = value;
    store.set("compositeOpacity", value);
    $("composite-opacity-value").textContent = `${Math.round(value * 100)}%`;
    if (state.composite) state.map.setBaseOpacity(value);
  });

  $("opacity-slider").addEventListener("input", (event) => {
    const value = Number(event.target.value) / 100;
    state.opacity = value;
    store.set("opacity", value);
    $("opacity-value").textContent = `${Math.round(value * 100)}%`;
    if (state.radar.enabled) state.map.setRadarOpacity(value);
    for (const id of state.weatherActive) {
      if (id !== "radar") state.map.setWeatherOpacity(id, value);
    }
    state.overlays?.setOpacity(value);
  });

  $("radar-play").addEventListener("click", () => {
    if (state.radar.playing) stopRadar();
    else startRadar();
  });
  $("radar-range").addEventListener("input", (event) => {
    applyRadarFrame(Number(event.target.value));
  });
  $("timeline-close").addEventListener("click", () => toggleRadar(false));

  document.addEventListener("keydown", (event) => {
    const tag = event.target.tagName;
    const typing = ["INPUT", "TEXTAREA", "SELECT"].includes(tag);
    if (!typing && !$("streetview-modal").classList.contains("hidden")) {
      if (event.key === "ArrowLeft") {
        event.preventDefault();
        stepStreetview(-1);
        return;
      }
      if (event.key === "ArrowRight") {
        event.preventDefault();
        stepStreetview(1);
        return;
      }
    }
    if (event.key === "/" && !typing) {
      event.preventDefault();
      $("search-input").focus();
    } else if (event.key === "Escape") {
      hideSearch();
      closeSettings();
      closeAmap3D();
      closeStreetview();
      hideWeather();
      hideWonder();
      state.bookmarks?.close();
      state.healthPanel?.close();
      state.measure?.disable();
      closeExportPanel();
      $("layer-panel").classList.remove("open");
      $("layers-btn").setAttribute("aria-expanded", "false");
    } else if ((event.key === "r" || event.key === "R") && !typing) {
      void randomPlace();
    }
  });
}

function bindRandomControls() {
  const randomSelect = $("random-mode");
  const randomQuick = $("random-mode-quick");
  const applyRandomMode = (mode) => {
    state.randomMode = mode;
    store.set("randomMode", mode);
    if (randomSelect) randomSelect.value = mode;
    if (randomQuick) randomQuick.value = mode;
  };
  if (randomSelect) {
    randomSelect.value = state.randomMode;
    randomSelect.addEventListener("change", () => applyRandomMode(randomSelect.value));
  }
  if (randomQuick) {
    randomQuick.value = state.randomMode;
    randomQuick.addEventListener("change", () => applyRandomMode(randomQuick.value));
  }
  $("random-btn").addEventListener("click", () => {
    void performRandomPlace();
  });
}

async function performRandomPlace() {
  const button = $("random-btn");
  if (button.dataset.busy === "1") return;
  button.dataset.busy = "1";
  const mapLoaded =
    state.map && typeof state.map.map.loaded === "function"
      ? state.map.map.loaded()
      : Boolean(state.map);
  if (!mapLoaded) toast("地图正在准备，马上随机传送…");
  try {
    await randomPlace();
  } catch (error) {
    console.error(error);
    toast(`随机传送失败：${error.message || error}`);
  } finally {
    delete button.dataset.busy;
  }
}

function waitForMap(timeout = 8000) {
  if (state.map) return Promise.resolve(state.map);
  return new Promise((resolve, reject) => {
    const started = Date.now();
    const timer = setInterval(() => {
      if (state.map) {
        clearInterval(timer);
        resolve(state.map);
      } else if (Date.now() - started > timeout) {
        clearInterval(timer);
        reject(new Error("地图尚未就绪"));
      }
    }, 50);
  });
}

function fetchJSONWithTimeout(url, timeout = 3500) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeout);
  return fetch(url, { signal: controller.signal })
    .then((response) => {
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      return response.json();
    })
    .finally(() => clearTimeout(timer));
}

function bindMapUI() {
  const health = $("status-health");
  health.addEventListener("click", () => state.healthPanel?.toggle());
  health.style.pointerEvents = "auto";
  health.style.cursor = "pointer";

  $("wonders-toggle").addEventListener("change", (event) => {
    setWondersVisible(event.target.checked);
  });
  $("wonders-btn").addEventListener("click", () => {
    setWondersVisible(!state.wondersVisible);
  });
  $("wonder-close").addEventListener("click", hideWonder);
}

init().catch((error) => {
  console.error(error);
  toast("应用初始化失败，请检查后端是否在运行");
});
