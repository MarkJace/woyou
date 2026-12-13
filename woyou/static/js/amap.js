/* 高德地图 JS API 2.0 的独立 3D 视图。
 *
 * 高德使用 GCJ-02，卧游主地图使用 WGS-84；这里只在打开 3D 视图时做一次转换，
 * 不改变主地图和本地数据的坐标系。Key 与安全密钥只保存在浏览器 localStorage。
 */
const PI = Math.PI;
const A = 6378245.0;
const EE = 0.006693421622965943;
const SCRIPT_ID = "woyou-amap-js";
const LOAD_TIMEOUT_MS = 20000;

let loadedKey = "";
let loading = null;

function outOfChina(lng, lat) {
  return lng < 72.004 || lng > 137.8347 || lat < 0.8293 || lat > 55.8271;
}

function transformLat(x, y) {
  let ret = -100 + 2 * x + 3 * y + 0.2 * y * y + 0.1 * x * y;
  ret +=
    0.2 * Math.sqrt(Math.abs(x)) +
    ((20 * Math.sin(6 * x * PI) + 20 * Math.sin(2 * x * PI)) * 2) / 3;
  ret += ((20 * Math.sin(y * PI) + 40 * Math.sin((y / 3) * PI)) * 2) / 3;
  ret += ((160 * Math.sin((y / 12) * PI) + 320 * Math.sin((y * PI) / 30)) * 2) / 3;
  return ret;
}

function transformLng(x, y) {
  let ret = 300 + x + 2 * y + 0.1 * x * x + 0.1 * x * y;
  ret +=
    0.1 * Math.sqrt(Math.abs(x)) +
    ((20 * Math.sin(6 * x * PI) + 20 * Math.sin(2 * x * PI)) * 2) / 3;
  ret += ((20 * Math.sin(x * PI) + 40 * Math.sin((x / 3) * PI)) * 2) / 3;
  ret += ((150 * Math.sin((x / 12) * PI) + 300 * Math.sin((x / 30) * PI)) * 2) / 3;
  return ret;
}

/** WGS-84 经纬度转 GCJ-02，返回 [lng, lat]。 */
export function wgs84ToGcj02(lng, lat) {
  if (outOfChina(lng, lat)) return [lng, lat];
  let dLat = transformLat(lng - 105, lat - 35);
  let dLng = transformLng(lng - 105, lat - 35);
  const radLat = (lat / 180) * PI;
  let magic = Math.sin(radLat);
  magic = 1 - EE * magic * magic;
  const sqrtMagic = Math.sqrt(magic);
  dLat = (dLat * 180) / (((A * (1 - EE)) / (magic * sqrtMagic)) * PI);
  dLng = (dLng * 180) / ((A / sqrtMagic) * Math.cos(radLat) * PI);
  return [lng + dLng, lat + dLat];
}

/** GCJ-02 经纬度近似转回 WGS-84，返回 [lng, lat]。 */
export function gcj02ToWgs84(lng, lat) {
  if (outOfChina(lng, lat)) return [lng, lat];
  const [gcjLng, gcjLat] = wgs84ToGcj02(lng, lat);
  return [lng * 2 - gcjLng, lat * 2 - gcjLat];
}

function setStatus(text) {
  const el = document.getElementById("amap-status");
  if (el) el.textContent = text;
}

function loadScript(key, securityCode) {
  if (window.AMap) return Promise.resolve();
  if (loading) return loading;
  window._AMapSecurityConfig = { securityJsCode: securityCode };
  loading = new Promise((resolve, reject) => {
    document.getElementById(SCRIPT_ID)?.remove();
    const script = document.createElement("script");
    script.id = SCRIPT_ID;
    script.async = true;
    script.src = `https://webapi.amap.com/maps?v=2.0&key=${encodeURIComponent(key)}`;
    const timer = window.setTimeout(() => {
      cleanup();
      reject(new Error("加载高德 JS API 超时，请检查网络或 Key 白名单"));
    }, LOAD_TIMEOUT_MS);
    const cleanup = () => {
      window.clearTimeout(timer);
      script.onload = null;
      script.onerror = null;
    };
    script.onload = () => {
      cleanup();
      if (window.AMap) resolve();
      else reject(new Error("高德 JS API 已加载，但 AMap 对象不可用"));
    };
    script.onerror = () => {
      cleanup();
      script.remove();
      reject(new Error("加载高德 JS API 失败，请检查网络、Key 与域名白名单"));
    };
    document.head.append(script);
  }).finally(() => {
    loading = null;
  });
  return loading;
}

export class AmapView {
  constructor() {
    this.map = null;
    this.container = null;
    this.marker = null;
    this.key = "";
    this.token = 0;
  }

  async open({ container, key, securityCode, center, zoom = 10, theme = "light" }) {
    const cleanKey = String(key || "").trim();
    const cleanSecurity = String(securityCode || "").trim();
    if (!cleanKey) throw new Error("请先填写高德 Web 端（JS API）Key");
    if (!cleanSecurity) throw new Error("请填写安全密钥 securityJsCode");
    if (window.AMap && loadedKey && loadedKey !== cleanKey) {
      throw new Error("Key 已变更，请刷新页面后再打开高德 3D");
    }

    this.close();
    const token = this.token;
    this.container = container;
    this.key = cleanKey;
    setStatus("正在加载高德 JS API…");
    await loadScript(cleanKey, cleanSecurity);
    if (token !== this.token) return null;
    loadedKey = cleanKey;
    if (!window.AMap) throw new Error("高德 JS API 不可用");

    const [lng, lat] = wgs84ToGcj02(center.lon ?? center.lng ?? 121.4737, center.lat ?? 31.2304);
    setStatus("正在初始化 3D 地图…");
    try {
      this.map = new window.AMap.Map(container, {
        viewMode: "3D",
        pitch: 55,
        rotation: 0,
        zoom: Math.min(18, Math.max(3, Math.round(Number(zoom) || 10))),
        center: [lng, lat],
        mapStyle: theme === "dark" ? "amap://styles/dark" : "amap://styles/normal",
        showBuildingBlock: true,
        resizeEnable: true,
        features: ["bg", "road", "building", "point"],
      });
      await new Promise((resolve) => {
        let settled = false;
        let timer = 0;
        const finish = () => {
          if (settled) return;
          settled = true;
          window.clearTimeout(timer);
          resolve();
        };
        timer = window.setTimeout(finish, 4000);
        window.AMap.plugin(
          ["AMap.ToolBar", "AMap.Scale", "AMap.ControlBar", "AMap.MapType"],
          finish
        );
      });
      if (token !== this.token) {
        this.close();
        return null;
      }
      if (window.AMap.ToolBar) {
        this.map.addControl(
          new window.AMap.ToolBar({ position: { right: "16px", bottom: "210px" } })
        );
      }
      if (window.AMap.Scale) this.map.addControl(new window.AMap.Scale());
      if (window.AMap.ControlBar) {
        this.map.addControl(
          new window.AMap.ControlBar({
            showZoomBar: true,
            showControlButton: true,
            position: { right: "16px", bottom: "120px" },
          })
        );
      }
      if (window.AMap.MapType) {
        this.map.addControl(
          new window.AMap.MapType({
            defaultType: 0,
            showTraffic: true,
            position: { right: "16px", bottom: "66px" },
          })
        );
      }
      if (window.AMap.Marker) {
        this.marker = new window.AMap.Marker({
          position: [lng, lat],
          title: "主地图中心",
        });
        this.marker.setMap(this.map);
      }
      setStatus("高德 3D · GCJ-02 · 拖拽旋转 / 右键俯仰");
      return { lng, lat };
    } catch (error) {
      this.close();
      throw error;
    }
  }

  close() {
    this.token += 1;
    if (this.map) {
      try {
        this.map.destroy();
      } catch {
        /* 关闭失败不阻塞界面 */
      }
      this.map = null;
    }
    this.marker = null;
    if (this.container) this.container.replaceChildren();
    this.container = null;
  }

  setCenter(center) {
    if (!this.map) return;
    const [lng, lat] = wgs84ToGcj02(center.lon ?? center.lng ?? 121.4737, center.lat ?? 31.2304);
    this.map.setCenter([lng, lat]);
    if (this.marker) this.marker.setPosition([lng, lat]);
  }

  setTheme(theme) {
    if (!this.map) return;
    this.map.setMapStyle(theme === "dark" ? "amap://styles/dark" : "amap://styles/normal");
  }
}
