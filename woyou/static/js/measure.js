/* 距离 / 面积测量：GeoJSON 叠加层 + 球面计算。 */

const EARTH_RADIUS = 6371008.8;

function haversine(a, b) {
  const toRad = Math.PI / 180;
  const dLat = (b.lat - a.lat) * toRad;
  const dLon = (b.lon - a.lon) * toRad;
  const lat1 = a.lat * toRad;
  const lat2 = b.lat * toRad;
  const h = Math.sin(dLat / 2) ** 2 + Math.sin(dLon / 2) ** 2 * Math.cos(lat1) * Math.cos(lat2);
  return 2 * EARTH_RADIUS * Math.asin(Math.min(1, Math.sqrt(h)));
}

/** 球面多边形面积（与 Turf 的 ringArea 相同）。 */
function ringArea(coords) {
  const toRad = Math.PI / 180;
  let total = 0;
  for (let i = 0; i < coords.length - 1; i += 1) {
    const [lon1, lat1] = coords[i];
    const [lon2, lat2] = coords[i + 1];
    total += (lon2 - lon1) * toRad * (2 + Math.sin(lat1 * toRad) + Math.sin(lat2 * toRad));
  }
  return Math.abs((total * EARTH_RADIUS * EARTH_RADIUS) / 2);
}

function formatDistance(meters) {
  return meters >= 1000 ? `${(meters / 1000).toFixed(2)} km` : `${meters.toFixed(0)} m`;
}

function formatArea(squareMeters) {
  if (squareMeters >= 1e6) return `${(squareMeters / 1e6).toFixed(2)} km²`;
  if (squareMeters >= 1e4) return `${(squareMeters / 1e4).toFixed(2)} 公顷`;
  return `${squareMeters.toFixed(0)} m²`;
}

export class MeasureTool {
  constructor(options) {
    this.map = options.map;
    this.getFormat = options.getFormat || (() => "dd");
    this.toast = options.toast;
    this.onChange = options.onChange;
    this.active = false;
    this.mode = "distance";
    this.points = [];
    this.sourceAdded = false;

    this.el = document.getElementById("measure-panel");
    this.valueEl = document.getElementById("measure-value");
    this.extraEl = document.getElementById("measure-extra");
    this.listEl = document.getElementById("measure-points");
    this.hintEl = document.getElementById("measure-hint");
    this.bind();
  }

  bind() {
    document.getElementById("measure-close").addEventListener("click", () => this.disable());
    document.getElementById("measure-undo").addEventListener("click", () => this.undo());
    document.getElementById("measure-clear").addEventListener("click", () => this.clear());
    for (const button of document.querySelectorAll("[data-measure]")) {
      button.addEventListener("click", () => this.setMode(button.dataset.measure));
    }
  }

  toggle() {
    if (this.active) this.disable();
    else this.enable(this.mode);
  }

  enable(mode = "distance") {
    if (this.map.isStyleLoaded && !this.map.isStyleLoaded()) {
      this.map.once("load", () => this.enable(mode));
      return;
    }
    this.active = true;
    this.mode = mode;
    this.points = [];
    this.el.classList.remove("hidden");
    document.body.classList.add("measuring");
    document.getElementById("measure-btn").classList.add("active");
    document.getElementById("measure-btn").setAttribute("aria-pressed", "true");
    this.map.getCanvas().style.cursor = "crosshair";
    this.ensureLayers();
    this.render();
  }

  disable() {
    this.active = false;
    this.points = [];
    this.el.classList.add("hidden");
    document.body.classList.remove("measuring");
    document.getElementById("measure-btn").classList.remove("active");
    document.getElementById("measure-btn").setAttribute("aria-pressed", "false");
    this.map.getCanvas().style.cursor = "";
    this.clearLayers();
    this.onChange?.();
  }

  setMode(mode) {
    if (this.mode === mode) return;
    this.mode = mode;
    this.points = [];
    for (const button of document.querySelectorAll("[data-measure]")) {
      button.classList.toggle("active", button.dataset.measure === mode);
    }
    this.hintEl.textContent =
      mode === "area" ? "点击地图添加多边形顶点，至少 3 个点" : "点击地图添加测量点";
    this.render();
  }

  addPoint(lngLat) {
    if (!this.active) return;
    this.points.push({ lat: lngLat.lat, lon: lngLat.lng });
    this.render();
  }

  undo() {
    this.points.pop();
    this.render();
  }

  clear() {
    this.points = [];
    this.render();
  }

  ensureLayers() {
    if (this.sourceAdded) return;
    this.map.addSource("measure", {
      type: "geojson",
      data: { type: "FeatureCollection", features: [] },
    });
    this.map.addLayer({
      id: "measure-fill",
      type: "fill",
      source: "measure",
      filter: ["==", ["geometry-type"], "Polygon"],
      paint: { "fill-color": "#0b6bcb", "fill-opacity": 0.16 },
    });
    this.map.addLayer({
      id: "measure-line",
      type: "line",
      source: "measure",
      filter: ["in", ["geometry-type"], ["literal", ["LineString", "Polygon"]]],
      paint: { "line-color": "#0b6bcb", "line-width": 2.5, "line-dasharray": [1.2, 1] },
    });
    this.map.addLayer({
      id: "measure-points",
      type: "circle",
      source: "measure",
      filter: ["==", ["geometry-type"], "Point"],
      paint: {
        "circle-radius": 4.5,
        "circle-color": "#ffffff",
        "circle-stroke-color": "#0b6bcb",
        "circle-stroke-width": 2,
      },
    });
    this.sourceAdded = true;
  }

  clearLayers() {
    for (const id of ["measure-points", "measure-line", "measure-fill"]) {
      if (this.map.getLayer(id)) this.map.removeLayer(id);
    }
    if (this.map.getSource("measure")) this.map.removeSource("measure");
    this.sourceAdded = false;
    if (this.valueEl) this.valueEl.textContent = "—";
    if (this.extraEl) this.extraEl.textContent = "—";
    if (this.listEl) this.listEl.replaceChildren();
  }

  render() {
    if (!this.map.getSource("measure")) return;
    const coords = this.points.map((point) => [point.lon, point.lat]);
    const features = coords.map(([lon, lat]) => ({
      type: "Feature",
      geometry: { type: "Point", coordinates: [lon, lat] },
      properties: {},
    }));

    let value = "—";
    let extra = "—";
    if (this.mode === "distance") {
      let total = 0;
      for (let i = 1; i < this.points.length; i += 1) {
        total += haversine(this.points[i - 1], this.points[i]);
      }
      if (coords.length >= 2) {
        features.push({
          type: "Feature",
          geometry: { type: "LineString", coordinates: coords },
          properties: {},
        });
        value = formatDistance(total);
        extra = `${this.points.length} 个点`;
      }
    } else if (coords.length >= 3) {
      const ring = [...coords, coords[0]];
      features.push({
        type: "Feature",
        geometry: { type: "Polygon", coordinates: [ring] },
        properties: {},
      });
      const area = ringArea(ring);
      let perimeter = 0;
      for (let i = 1; i < ring.length; i += 1) {
        perimeter += haversine(
          { lat: ring[i - 1][1], lon: ring[i - 1][0] },
          { lat: ring[i][1], lon: ring[i][0] }
        );
      }
      value = formatArea(area);
      extra = `周长 ${formatDistance(perimeter)}`;
    } else if (coords.length === 2) {
      features.push({
        type: "Feature",
        geometry: { type: "LineString", coordinates: coords },
        properties: {},
      });
      value = formatDistance(haversine(this.points[0], this.points[1]));
      extra = "至少 3 个点才能计算面积";
    }

    this.map.getSource("measure").setData({
      type: "FeatureCollection",
      features,
    });
    this.valueEl.textContent = value;
    this.extraEl.textContent = extra;

    this.listEl.replaceChildren();
    for (const point of this.points) {
      const row = document.createElement("div");
      row.className = "measure-point";
      row.textContent = this.getFormat(point.lat, point.lon);
      this.listEl.append(row);
    }
  }
}
