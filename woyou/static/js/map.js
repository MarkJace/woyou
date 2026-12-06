/* 地图初始化、底图切换、天气叠加与雷达帧控制 */
const maplibregl = window.maplibregl;

const BASE_PREFIX = "base-";
const WEATHER_PREFIX = "weather-";
const RADAR_ID = "radar-overlay";
const LABELS_URL = "https://tiles.openfreemap.org/planet";
const LABELS_GLYPHS = "https://tiles.openfreemap.org/fonts/{fontstack}/{range}.pbf";
const LABEL_LAYER_IDS = [
  "labels-country",
  "labels-state",
  "labels-city",
  "labels-capital",
  "labels-town",
  "labels-village",
  "labels-road",
];
const LABEL_TEXT = ["coalesce", ["get", "name:zh"], ["get", "name:latin"], ["get", "name"]];
const WONDER_LAYER_IDS = ["wonders-clusters", "wonders-points"];
const VOLCANO_LAYER_IDS = ["volcanoes-clusters", "volcanoes-points"];
const RIVER_LAYER_IDS = [
  "river-basins-fill",
  "river-basins-outline",
  "river-selected-fill",
  "river-selected-outline",
  "river-lines",
  "river-hit",
  "river-labels",
];

export class WoyouMap {
  constructor(container, options) {
    this.sources = options.sources || [];
    this.baseSources = this.sources.filter((s) => s.category === "base");
    this.weatherSources = this.sources.filter((s) => s.category === "weather");
    this.overlaySources = this.sources.filter((s) => s.category === "overlay");
    this.elevationId = null;
    this.elevationEnabled = false;
    this.labels = true;
    this.terrainId = null;
    this._baseTiles = new Map();
    this.terrainEnabled = false;
    this.hillshadeEnabled = false;
    this.exaggeration = 1.3;
    this.vectorSources = this.sources.filter(
      (source) =>
        source.type === "vector" || (source.type === "pmtiles" && (source.layers || []).length > 0)
    );
    this.currentBase = options.base || this.baseSources[0]?.id;
    this.onClick = options.onClick;
    this.onMoveEnd = options.onMoveEnd;
    this.onMouseMove = options.onMouseMove;
    this.onStreetviewClick = options.onStreetviewClick;
    this.onWonderClick = options.onWonderClick;
    this.onVolcanoClick = options.onVolcanoClick;
    this.onRiverClick = options.onRiverClick;
    this.wondersVisible = true;
    this.volcanoesVisible = false;
    this.riversVisible = false;
    this._svBound = false;
    this._riverBound = false;
    this.selectedBasinIds = [];
    this.riverBasinFeatures = [];

    const style = this._buildStyle();
    this.map = new maplibregl.Map({
      container,
      style,
      center: [options.center[0], options.center[1]],
      zoom: options.zoom,
      minZoom: 1,
      maxZoom: 19,
      maxPitch: 75,
      maxTileCacheSize: 200,
      attributionControl: false,
      antialias: true,
      dragRotate: true,
      pitchWithRotate: true,
    });

    this.map.addControl(
      new maplibregl.NavigationControl({ showCompass: true, visualizePitch: true }),
      "top-right"
    );
    this.map.addControl(
      new maplibregl.ScaleControl({ maxWidth: 110, unit: "metric" }),
      "bottom-right"
    );

    this.ready = new Promise((resolve) => {
      this.map.on("load", () => resolve());
    });

    this.map.on("click", (event) => {
      let city = null;
      try {
        const layers = VOLCANO_LAYER_IDS.filter((id) => this.map.getLayer(id));
        if (layers.length) {
          const features = this.map.queryRenderedFeatures(event.point, { layers });
          const feature = features[0];
          if (feature) {
            const props = feature.properties || {};
            if (props.cluster) {
              const source = this.map.getSource("volcanoes");
              const clusterId = props.cluster_id;
              if (source && clusterId !== undefined) {
                source
                  .getClusterExpansionZoom(clusterId)
                  .then((zoom) => {
                    this.map.flyTo({
                      center: feature.geometry.coordinates,
                      zoom: Math.min(zoom + 0.2, 10),
                    });
                  })
                  .catch(() => {});
              }
            } else if (props.id) {
              this.onVolcanoClick?.(props);
            }
            return;
          }
        }
      } catch {
        /* 样式尚未就绪时忽略拾取失败 */
      }
      try {
        if (this._pickNaturePoint(event, "lakes")) return;
      } catch {
        /* 样式尚未就绪时忽略拾取失败 */
      }
      try {
        if (this._pickNaturePoint(event, "mountains")) return;
      } catch {
        /* 样式尚未就绪时忽略拾取失败 */
      }
      try {
        if (this._pickNaturePolygon(event, "basins")) return;
      } catch {
        /* 样式尚未就绪时忽略拾取失败 */
      }
      try {
        if (this._pickNaturePolygon(event, "deserts")) return;
      } catch {
        /* 样式尚未就绪时忽略拾取失败 */
      }
      for (const id of ["rainforests", "grasslands", "permafrost"]) {
        try {
          if (this._pickNaturePolygon(event, id)) return;
        } catch {
          /* 样式尚未就绪时忽略拾取失败 */
        }
      }
      try {
        const layers = WONDER_LAYER_IDS.filter((id) => this.map.getLayer(id));
        if (layers.length) {
          const features = this.map.queryRenderedFeatures(event.point, { layers });
          const feature = features[0];
          if (feature) {
            const props = feature.properties || {};
            if (props.cluster) {
              const source = this.map.getSource("wonders");
              const clusterId = props.cluster_id;
              if (source && clusterId !== undefined) {
                source
                  .getClusterExpansionZoom(clusterId)
                  .then((zoom) => {
                    this.map.flyTo({
                      center: feature.geometry.coordinates,
                      zoom: Math.min(zoom + 0.2, 8),
                    });
                  })
                  .catch(() => {});
              }
            } else if (props.id) {
              this.onWonderClick?.(props);
            }
            return;
          }
        }
      } catch {
        /* 样式尚未就绪时忽略拾取失败 */
      }
      try {
        const riverHitLayers = ["river-hit", "river-lines"].filter((id) => this.map.getLayer(id));
        if (riverHitLayers.length) {
          const features = this.map.queryRenderedFeatures(event.point, {
            layers: riverHitLayers,
          });
          if (features[0]) {
            this.onRiverClick?.(features[0].properties || {});
            return;
          }
        }
      } catch {
        /* 样式尚未就绪时忽略拾取失败 */
      }
      try {
        const layers = ["labels-city", "labels-capital", "labels-town"].filter((id) =>
          this.map.getLayer(id)
        );
        if (layers.length) {
          const features = this.map.queryRenderedFeatures(event.point, { layers });
          const feature = features.find((item) => {
            const props = item.properties || {};
            return props["name:zh"] || props.name;
          });
          if (feature) {
            const props = feature.properties || {};
            city = {
              name: props["name:zh"] || props.name,
              nameEn: props["name:latin"] || props.name_en || "",
            };
          }
        }
      } catch {
        /* 样式尚未就绪时忽略拾取失败 */
      }
      this.onClick?.(event.lngLat, city);
    });
    this.map.on("moveend", () => {
      this.onMoveEnd?.(this.map.getCenter(), this.map.getZoom());
    });
    this.map.on("mousemove", (event) => {
      this.onMouseMove?.(event.lngLat);
    });
    window.addEventListener("resize", () => this.map.resize());
  }

  _buildStyle() {
    const style = { version: 8, sources: {}, layers: [] };
    for (const source of this.baseSources) {
      const id = `${BASE_PREFIX}${source.id}`;
      const tilesUrl = `/tiles/${source.id}/{z}/{x}/{y}`;
      this._baseTiles.set(source.id, tilesUrl);
      style.sources[id] = {
        type: "raster",
        tiles: [tilesUrl],
        tileSize: source.tile_size || 256,
        maxzoom: source.max_zoom || 19,
      };
      style.layers.push({
        id,
        type: "raster",
        source: id,
        paint: { "raster-opacity": 1, "raster-fade-duration": 0 },
        layout: { visibility: source.id === this.currentBase ? "visible" : "none" },
      });
    }
    for (const source of this.weatherSources) {
      const id = `${WEATHER_PREFIX}${source.id}`;
      style.sources[id] = {
        type: "raster",
        tiles: [`/tiles/${source.id}/{z}/{x}/{y}`],
        tileSize: source.tile_size || 256,
        maxzoom: source.max_zoom || 19,
      };
      style.layers.push({
        id,
        type: "raster",
        source: id,
        paint: {
          "raster-opacity": source.opacity ?? 0.55,
          "raster-fade-duration": 0,
        },
        layout: { visibility: "none" },
      });
    }
    for (const source of this.overlaySources) {
      const id = `overlay-${source.id}`;
      if (!this.elevationId) this.elevationId = id;
      style.sources[id] = {
        type: "raster",
        tiles: [`/tiles/${source.id}/{z}/{x}/{y}`],
        tileSize: source.tile_size || 256,
        maxzoom: source.max_zoom || 12,
        attribution: source.attribution || "",
      };
      style.layers.push({
        id,
        type: "raster",
        source: id,
        paint: {
          "raster-opacity": source.opacity ?? 0.65,
          "raster-fade-duration": 0,
        },
        layout: { visibility: "none" },
      });
    }
    // 矢量标注：OpenFreeMap 无需 key，且带 name:zh，可显示中文地名。
    style.glyphs = LABELS_GLYPHS;
    const dem = this.sources.find((source) => source.type === "raster-dem");
    if (dem) {
      this.terrainId = "terrain-dem";
      style.sources[this.terrainId] = {
        type: "raster-dem",
        tiles: [`/tiles/${dem.id}/{z}/{x}/{y}`],
        tileSize: dem.tile_size || 256,
        maxzoom: dem.max_zoom || 15,
        encoding: dem.encoding || "terrarium",
        attribution: dem.attribution || "",
      };
      style.layers.push({
        id: "hillshade",
        type: "hillshade",
        source: this.terrainId,
        paint: {
          "hillshade-exaggeration": 0.45,
          "hillshade-shadow-color": "rgba(30, 42, 56, 0.55)",
          "hillshade-highlight-color": "rgba(255, 255, 255, 0.35)",
          "hillshade-accent-color": "rgba(20, 30, 40, 0.35)",
        },
        layout: { visibility: "none" },
      });
    }

    // 矢量 / PMTiles 图层：样式层由 sources.yaml 的 layers 提供。
    for (const source of this.vectorSources) {
      const id = `vector-${source.id}`;
      style.sources[id] = {
        type: "vector",
        tiles: [`/tiles/${source.id}/{z}/{x}/{y}`],
        minzoom: source.min_zoom || 0,
        maxzoom: source.max_zoom || 14,
        attribution: source.attribution || "",
      };
      for (const layer of source.layers || []) {
        if (!layer?.id || !layer?.type || !layer?.["source-layer"]) continue;
        style.layers.push({
          ...layer,
          id: `${id}-${layer.id}`,
          source: id,
        });
      }
    }

    style.sources["labels"] = {
      type: "vector",
      url: LABELS_URL,
      attribution: "© OpenMapTiles © OpenStreetMap contributors",
    };
    style.layers.push(
      {
        id: "labels-country",
        type: "symbol",
        source: "labels",
        "source-layer": "place",
        maxzoom: 9,
        filter: ["==", ["get", "class"], "country"],
        layout: {
          "text-field": LABEL_TEXT,
          "text-font": ["Noto Sans Bold"],
          "text-size": ["interpolate", ["linear"], ["zoom"], 2, 10, 6, 16],
          "text-max-width": 6.5,
          "text-transform": "uppercase",
          "text-padding": 2,
          visibility: "none",
        },
        paint: {
          "text-color": "#3d4653",
          "text-halo-color": "rgba(255,255,255,0.92)",
          "text-halo-width": 1.2,
        },
      },
      {
        id: "labels-state",
        type: "symbol",
        source: "labels",
        "source-layer": "place",
        minzoom: 3,
        maxzoom: 8,
        filter: ["==", ["get", "class"], "state"],
        layout: {
          "text-field": LABEL_TEXT,
          "text-font": ["Noto Sans Italic"],
          "text-size": ["interpolate", ["linear"], ["zoom"], 3, 10, 8, 14],
          "text-max-width": 9,
          "text-letter-spacing": 0.08,
          "text-transform": "uppercase",
          visibility: "none",
        },
        paint: {
          "text-color": "#4b5563",
          "text-halo-color": "rgba(255,255,255,0.92)",
          "text-halo-width": 1.2,
        },
      },
      {
        id: "labels-city",
        type: "symbol",
        source: "labels",
        "source-layer": "place",
        minzoom: 3,
        filter: ["all", ["==", ["get", "class"], "city"], ["!=", ["get", "capital"], 2]],
        layout: {
          "text-field": LABEL_TEXT,
          "text-font": ["Noto Sans Regular"],
          "text-size": ["interpolate", ["exponential", 1.2], ["zoom"], 4, 11, 7, 14, 11, 18],
          "text-max-width": 8,
          "text-padding": 4,
          visibility: "none",
        },
        paint: {
          "text-color": "#1f2937",
          "text-halo-color": "rgba(255,255,255,0.95)",
          "text-halo-width": 1.4,
        },
      },
      {
        id: "labels-capital",
        type: "symbol",
        source: "labels",
        "source-layer": "place",
        minzoom: 3,
        filter: ["all", ["==", ["get", "class"], "city"], ["==", ["get", "capital"], 2]],
        layout: {
          "text-field": LABEL_TEXT,
          "text-font": ["Noto Sans Bold"],
          "text-size": ["interpolate", ["exponential", 1.2], ["zoom"], 4, 12, 7, 15, 11, 20],
          "text-max-width": 8,
          "text-padding": 4,
          visibility: "none",
        },
        paint: {
          "text-color": "#111827",
          "text-halo-color": "rgba(255,255,255,0.95)",
          "text-halo-width": 1.5,
        },
      },
      {
        id: "labels-town",
        type: "symbol",
        source: "labels",
        "source-layer": "place",
        minzoom: 6,
        filter: ["==", ["get", "class"], "town"],
        layout: {
          "text-field": LABEL_TEXT,
          "text-font": ["Noto Sans Regular"],
          "text-size": ["interpolate", ["exponential", 1.2], ["zoom"], 7, 12, 11, 14],
          "text-max-width": 8,
          visibility: "none",
        },
        paint: {
          "text-color": "#374151",
          "text-halo-color": "rgba(255,255,255,0.92)",
          "text-halo-width": 1.2,
        },
      },
      {
        id: "labels-village",
        type: "symbol",
        source: "labels",
        "source-layer": "place",
        minzoom: 9,
        filter: ["==", ["get", "class"], "village"],
        layout: {
          "text-field": LABEL_TEXT,
          "text-font": ["Noto Sans Regular"],
          "text-size": ["interpolate", ["linear"], ["zoom"], 10, 11, 14, 13],
          "text-max-width": 7,
          visibility: "none",
        },
        paint: {
          "text-color": "#4b5563",
          "text-halo-color": "rgba(255,255,255,0.9)",
          "text-halo-width": 1,
        },
      },
      {
        id: "labels-road",
        type: "symbol",
        source: "labels",
        "source-layer": "transportation_name",
        minzoom: 13,
        filter: ["has", "name"],
        layout: {
          "text-field": ["coalesce", ["get", "name:zh"], ["get", "name"]],
          "text-font": ["Noto Sans Regular"],
          "text-size": ["interpolate", ["linear"], ["zoom"], 13, 10, 16, 12],
          "text-max-width": 6,
          "symbol-placement": "line",
          "text-rotation-alignment": "map",
          "text-pitch-alignment": "viewport",
          visibility: "none",
        },
        paint: {
          "text-color": "#4f5b6b",
          "text-halo-color": "rgba(255,255,255,0.92)",
          "text-halo-width": 1.1,
        },
      }
    );
    return style;
  }

  async loadWonders(data) {
    await this.ready;
    if (this.map.getSource("wonders")) {
      this.map.getSource("wonders").setData(data);
      this.setWondersVisible(this.wondersVisible);
      return;
    }
    this.map.addSource("wonders", {
      type: "geojson",
      data,
      cluster: true,
      clusterMaxZoom: 6,
      clusterRadius: 44,
    });
    this.map.addLayer({
      id: "wonders-clusters",
      type: "circle",
      source: "wonders",
      filter: ["has", "point_count"],
      paint: {
        "circle-color": "#17463d",
        "circle-radius": ["step", ["get", "point_count"], 15, 10, 19, 30, 23],
        "circle-stroke-width": 2,
        "circle-stroke-color": "#ffffff",
        "circle-opacity": 0.92,
      },
    });
    this.map.addLayer({
      id: "wonders-cluster-count",
      type: "symbol",
      source: "wonders",
      filter: ["has", "point_count"],
      layout: {
        "text-field": ["get", "point_count_abbreviated"],
        "text-font": ["Noto Sans Bold"],
        "text-size": 11,
        "text-allow-overlap": true,
      },
      paint: { "text-color": "#ffffff" },
    });
    this.map.addLayer({
      id: "wonders-points",
      type: "circle",
      source: "wonders",
      filter: ["!", ["has", "point_count"]],
      paint: {
        "circle-color": [
          "match",
          ["get", "group"],
          "mountain",
          "#2f9e73",
          "water",
          "#2f80ed",
          "geology",
          "#c26a3d",
          "ecology",
          "#5f9e4a",
          "polar",
          "#55b7c9",
          "religious",
          "#8b5cf6",
          "heritage",
          "#d9862f",
          "engineering",
          "#e05a5a",
          "#7a8699",
        ],
        "circle-radius": ["interpolate", ["linear"], ["zoom"], 3, 4.5, 8, 7],
        "circle-stroke-width": 2,
        "circle-stroke-color": "#ffffff",
        "circle-opacity": 0.96,
      },
    });
    this.setWondersVisible(this.wondersVisible);
  }

  setWondersVisible(visible) {
    this.wondersVisible = visible;
    if (!this.map.getLayer("wonders-points")) return;
    const value = visible ? "visible" : "none";
    for (const id of [...WONDER_LAYER_IDS, "wonders-cluster-count"]) {
      if (this.map.getLayer(id)) this.map.setLayoutProperty(id, "visibility", value);
    }
  }

  async loadVolcanoes(data) {
    await this.ready;
    if (this.map.getSource("volcanoes")) {
      this.map.getSource("volcanoes").setData(data);
      this.setVolcanoesVisible(this.volcanoesVisible);
      return;
    }
    this.map.addSource("volcanoes", {
      type: "geojson",
      data,
      cluster: true,
      clusterMaxZoom: 6,
      clusterRadius: 44,
    });
    this.map.addLayer({
      id: "volcanoes-clusters",
      type: "circle",
      source: "volcanoes",
      filter: ["has", "point_count"],
      paint: {
        "circle-color": "#9a3412",
        "circle-radius": ["step", ["get", "point_count"], 14, 10, 18, 30, 22],
        "circle-stroke-width": 2,
        "circle-stroke-color": "#ffffff",
        "circle-opacity": 0.92,
      },
    });
    this.map.addLayer({
      id: "volcanoes-cluster-count",
      type: "symbol",
      source: "volcanoes",
      filter: ["has", "point_count"],
      layout: {
        "text-field": ["get", "point_count_abbreviated"],
        "text-font": ["Noto Sans Bold"],
        "text-size": 11,
        "text-allow-overlap": true,
      },
      paint: { "text-color": "#ffffff" },
    });
    this.map.addLayer({
      id: "volcanoes-points",
      type: "circle",
      source: "volcanoes",
      filter: ["!", ["has", "point_count"]],
      paint: {
        "circle-color": [
          "match",
          ["get", "status"],
          "活跃",
          "#dc2626",
          "休眠",
          "#d97706",
          "#7a8699",
        ],
        "circle-radius": ["interpolate", ["linear"], ["zoom"], 2, 4.5, 6, 6.5, 12, 9],
        "circle-stroke-width": 2,
        "circle-stroke-color": "#ffffff",
        "circle-opacity": 0.96,
      },
    });
    if (!this._volcanoBound) {
      this.map.on("mouseenter", "volcanoes-points", () => {
        this.map.getCanvas().style.cursor = "pointer";
      });
      this.map.on("mouseleave", "volcanoes-points", () => {
        this.map.getCanvas().style.cursor = "";
      });
      this._volcanoBound = true;
    }
    this.setVolcanoesVisible(this.volcanoesVisible);
  }

  setVolcanoesVisible(visible) {
    this.volcanoesVisible = visible;
    if (!this.map.getLayer("volcanoes-points")) return;
    const value = visible ? "visible" : "none";
    for (const id of [...VOLCANO_LAYER_IDS, "volcanoes-cluster-count"]) {
      if (this.map.getLayer(id)) this.map.setLayoutProperty(id, "visibility", value);
    }
  }

  _pickNaturePoint(event, id) {
    const layers = [`${id}-clusters`, `${id}-points`].filter((layer) => this.map.getLayer(layer));
    if (!layers.length) return false;
    const feature = this.map.queryRenderedFeatures(event.point, { layers })[0];
    if (!feature) return false;
    const props = feature.properties || {};
    if (props.cluster) {
      this._expandCluster(id, feature, 9);
    } else if (props.id) {
      this._natureCallbacks?.[id]?.(props);
    }
    return true;
  }

  _expandCluster(sourceId, feature, maxZoom) {
    const source = this.map.getSource(sourceId);
    const clusterId = feature.properties?.cluster_id;
    if (!source || clusterId === undefined) return;
    source
      .getClusterExpansionZoom(clusterId)
      .then((zoom) => {
        this.map.flyTo({
          center: feature.geometry.coordinates,
          zoom: Math.min(zoom + 0.2, maxZoom),
        });
      })
      .catch(() => {});
  }

  async loadNaturePoints(options) {
    const { id, data, color, clusterColor = "#475569", radius = 5.5 } = options;
    await this.ready;
    this._natureCallbacks ||= {};
    this._natureVisible ||= {};
    this._natureCallbacks[id] = options.onClick;
    if (!(id in this._natureVisible)) this._natureVisible[id] = false;

    const existing = this.map.getSource(id);
    if (existing) {
      existing.setData(data);
      this.setNatureVisible(id, this._natureVisible[id]);
      return;
    }

    this.map.addSource(id, {
      type: "geojson",
      data,
      cluster: true,
      clusterMaxZoom: 6,
      clusterRadius: 44,
    });
    this.map.addLayer({
      id: `${id}-clusters`,
      type: "circle",
      source: id,
      filter: ["has", "point_count"],
      paint: {
        "circle-color": clusterColor,
        "circle-radius": ["step", ["get", "point_count"], 14, 10, 18, 30, 22],
        "circle-stroke-width": 2,
        "circle-stroke-color": "#ffffff",
        "circle-opacity": 0.92,
      },
    });
    this.map.addLayer({
      id: `${id}-cluster-count`,
      type: "symbol",
      source: id,
      filter: ["has", "point_count"],
      layout: {
        "text-field": ["get", "point_count_abbreviated"],
        "text-font": ["Noto Sans Bold"],
        "text-size": 11,
        "text-allow-overlap": true,
      },
      paint: { "text-color": "#ffffff" },
    });
    this.map.addLayer({
      id: `${id}-points`,
      type: "circle",
      source: id,
      filter: ["!", ["has", "point_count"]],
      paint: {
        "circle-color": color,
        "circle-radius": [
          "interpolate",
          ["linear"],
          ["zoom"],
          2,
          radius,
          6,
          radius + 2,
          12,
          radius + 4,
        ],
        "circle-stroke-width": 2,
        "circle-stroke-color": "#ffffff",
        "circle-opacity": 0.96,
      },
    });
    this._natureHoverBound ||= new Set();
    if (!this._natureHoverBound.has(id)) {
      this.map.on("mouseenter", `${id}-points`, () => {
        this.map.getCanvas().style.cursor = "pointer";
      });
      this.map.on("mouseleave", `${id}-points`, () => {
        this.map.getCanvas().style.cursor = "";
      });
      this._natureHoverBound.add(id);
    }
    this.setNatureVisible(id, this._natureVisible[id]);
  }

  setNatureVisible(id, visible) {
    this._natureVisible ||= {};
    this._natureVisible[id] = visible;
    const value = visible ? "visible" : "none";
    for (const layer of [`${id}-clusters`, `${id}-cluster-count`, `${id}-points`]) {
      if (this.map.getLayer(layer)) {
        this.map.setLayoutProperty(layer, "visibility", value);
      }
    }
  }

  _pickNaturePolygon(event, id) {
    const layers = [`${id}-fill`, `${id}-outline`, `${id}-labels`].filter((layer) =>
      this.map.getLayer(layer)
    );
    if (!layers.length) return false;
    const feature = this.map.queryRenderedFeatures(event.point, { layers })[0];
    if (!feature) return false;
    const props = feature.properties || {};
    if (props.id) this._natureCallbacks?.[id]?.(props);
    return true;
  }

  async loadNaturePolygons(options) {
    const { id, data, fillColor, lineColor, labelColor = "#3f3f46" } = options;
    await this.ready;
    this._natureCallbacks ||= {};
    this._natureVisible ||= {};
    this._natureCallbacks[id] = options.onClick;
    if (!(id in this._natureVisible)) this._natureVisible[id] = false;

    const existing = this.map.getSource(id);
    if (existing) {
      existing.setData(data);
      this.setNaturePolygonVisible(id, this._natureVisible[id]);
      return;
    }

    this.map.addSource(id, { type: "geojson", data });
    this.map.addLayer({
      id: `${id}-fill`,
      type: "fill",
      source: id,
      paint: {
        "fill-color": fillColor,
        "fill-opacity": 0.14,
      },
    });
    this.map.addLayer({
      id: `${id}-outline`,
      type: "line",
      source: id,
      paint: {
        "line-color": lineColor,
        "line-width": ["interpolate", ["linear"], ["zoom"], 1, 1, 6, 1.8, 12, 2.4],
        "line-opacity": 0.8,
      },
    });
    this.map.addLayer({
      id: `${id}-labels`,
      type: "symbol",
      source: id,
      minzoom: 1,
      layout: {
        "text-field": ["get", "name"],
        "text-font": ["Noto Sans Bold"],
        "text-size": ["interpolate", ["linear"], ["zoom"], 2, 10, 6, 13, 12, 15],
        "text-max-width": 8,
        "text-padding": 2,
      },
      paint: {
        "text-color": labelColor,
        "text-halo-color": "rgba(255,255,255,0.9)",
        "text-halo-width": 1.3,
      },
    });
    this._natureHoverBound ||= new Set();
    if (!this._natureHoverBound.has(id)) {
      this.map.on("mouseenter", `${id}-fill`, () => {
        this.map.getCanvas().style.cursor = "pointer";
      });
      this.map.on("mouseleave", `${id}-fill`, () => {
        this.map.getCanvas().style.cursor = "";
      });
      this._natureHoverBound.add(id);
    }
    this.setNaturePolygonVisible(id, this._natureVisible[id]);
  }

  setNaturePolygonVisible(id, visible) {
    this._natureVisible ||= {};
    this._natureVisible[id] = visible;
    const value = visible ? "visible" : "none";
    for (const layer of [`${id}-fill`, `${id}-outline`, `${id}-labels`]) {
      if (this.map.getLayer(layer)) {
        this.map.setLayoutProperty(layer, "visibility", value);
      }
    }
  }

  async setLabels(visible, defer = false) {
    this.labels = visible;
    await this.ready;
    const clean = {
      osm: "esri-light",
      "esri-street": "esri-light",
      "osm-hot": "esri-light",
      "esri-topo": "esri-terrain-clean",
    };
    for (const source of this.baseSources) {
      if (!clean[source.id]) continue;
      const id = `${BASE_PREFIX}${source.id}`;
      const replacement = visible ? source : this.sources.find((s) => s.id === clean[source.id]);
      if (!replacement) continue;
      const targetTiles = `/tiles/${replacement.id}/{z}/{x}/{y}`;
      if (this._baseTiles.get(source.id) === targetTiles) continue;
      const layers = this.map.getStyle().layers;
      const index = layers.findIndex((layer) => layer.id === id);
      const layer = layers[index];
      const before = layers[index + 1]?.id;
      this.map.removeLayer(id);
      this.map.removeSource(id);
      this.map.addSource(id, {
        type: "raster",
        tiles: [targetTiles],
        tileSize: replacement.tile_size || 256,
        maxzoom: replacement.max_zoom || 19,
      });
      this.map.addLayer(layer, before);
      this._baseTiles.set(source.id, targetTiles);
    }
    if (defer) {
      // 首屏先让底图瓦片占满连接，再显示标注（OpenFreeMap 的 PBF 与中文字体较重）。
      clearTimeout(this._labelsTimer);
      this._labelsTimer = setTimeout(() => {
        const started = Date.now();
        const show = () => {
          const loaded =
            typeof this.map.areTilesLoaded === "function" ? this.map.areTilesLoaded() : true;
          if (loaded || Date.now() - started > 2500) this.updateLabels();
          else setTimeout(show, 300);
        };
        show();
      }, 700);
    } else {
      this.updateLabels();
    }
  }

  updateLabels() {
    // 街道栅格自带文字；影像、无云影像和浅色街道图用矢量标注补齐。
    const visibleBases = this.baseSources.filter(
      (source) =>
        this.map.getLayoutProperty(`${BASE_PREFIX}${source.id}`, "visibility") === "visible"
    );
    const embedded = visibleBases.some((source) =>
      ["osm", "esri-street", "osm-hot", "esri-topo"].includes(source.id)
    );
    const show = this.labels && !embedded;
    for (const id of LABEL_LAYER_IDS) {
      if (this.map.getLayer(id)) {
        this.map.setLayoutProperty(id, "visibility", show ? "visible" : "none");
      }
    }
  }

  async setBase(id) {
    await this.ready;
    this.currentBase = id;
    for (const source of this.baseSources) {
      const layerId = `${BASE_PREFIX}${source.id}`;
      if (this.map.getLayer(layerId)) {
        this.map.setLayoutProperty(layerId, "visibility", source.id === id ? "visible" : "none");
        this.map.setPaintProperty(layerId, "raster-opacity", 1);
      }
    }
    this.updateLabels();
  }

  async setBaseLayers(primary, ids, opacity = 0.5) {
    await this.ready;
    this.currentBase = primary;
    const visible = new Set([primary, ...ids]);
    for (const source of this.baseSources) {
      const layerId = `${BASE_PREFIX}${source.id}`;
      if (!this.map.getLayer(layerId)) continue;
      const isVisible = visible.has(source.id);
      this.map.setLayoutProperty(layerId, "visibility", isVisible ? "visible" : "none");
      this.map.setPaintProperty(layerId, "raster-opacity", source.id === primary ? 1 : opacity);
    }
    this.updateLabels();
  }

  async setBaseOpacity(opacity) {
    await this.ready;
    for (const source of this.baseSources) {
      if (source.id === this.currentBase) continue;
      const layerId = `${BASE_PREFIX}${source.id}`;
      if (this.map.getLayer(layerId)) {
        this.map.setPaintProperty(layerId, "raster-opacity", opacity);
      }
    }
  }

  async setTerrain(enabled, exaggeration = this.exaggeration) {
    await this.ready;
    if (!this.terrainId || !this.map.getSource(this.terrainId)) return false;
    this.exaggeration = exaggeration;
    if (enabled) {
      this.map.setTerrain({ source: this.terrainId, exaggeration });
      this.terrainEnabled = true;
      this.map.easeTo({ pitch: Math.max(this.map.getPitch(), 52), duration: 700 });
    } else {
      this.map.setTerrain(null);
      this.terrainEnabled = false;
      this.map.easeTo({ pitch: 0, bearing: 0, duration: 500 });
    }
    return true;
  }

  async setHillshade(enabled) {
    await this.ready;
    if (!this.map.getLayer("hillshade")) return false;
    this.hillshadeEnabled = enabled;
    this.map.setLayoutProperty("hillshade", "visibility", enabled ? "visible" : "none");
    return true;
  }

  async setTerrainExaggeration(value) {
    await this.ready;
    this.exaggeration = value;
    if (this.terrainEnabled) {
      this.map.setTerrain({ source: this.terrainId, exaggeration: value });
    }
  }

  async loadRivers(data) {
    await this.ready;
    this.riverBasinFeatures = data.basins.features || [];
    if (this.map.getSource("river-basins")) {
      this.map.getSource("river-basins").setData(data.basins);
      this.map.getSource("rivers").setData(data.rivers);
      this.setSelectedBasins(this.selectedBasinIds);
      this.setRiversVisible(this.riversVisible);
      return;
    }
    this.map.addSource("river-basins", { type: "geojson", data: data.basins });
    const beforeWonder = this.map.getLayer("wonders-clusters") ? "wonders-clusters" : undefined;
    this.map.addLayer(
      {
        id: "river-basins-fill",
        type: "fill",
        source: "river-basins",
        paint: { "fill-color": "#2f80ed", "fill-opacity": 0.1 },
      },
      beforeWonder
    );
    this.map.addLayer(
      {
        id: "river-basins-outline",
        type: "line",
        source: "river-basins",
        paint: { "line-color": "#5b9bd5", "line-width": 0.8, "line-opacity": 0.65 },
      },
      beforeWonder
    );
    this.map.addSource("selected-basins", {
      type: "geojson",
      data: { type: "FeatureCollection", features: [] },
    });
    this.map.addLayer(
      {
        id: "river-selected-fill",
        type: "fill",
        source: "selected-basins",
        paint: { "fill-color": "#1d4ed8", "fill-opacity": 0.3 },
      },
      beforeWonder
    );
    this.map.addLayer(
      {
        id: "river-selected-outline",
        type: "line",
        source: "selected-basins",
        paint: { "line-color": "#1d4ed8", "line-width": 2.4, "line-opacity": 0.95 },
      },
      beforeWonder
    );
    this.map.addSource("rivers", { type: "geojson", data: data.rivers });
    this.map.addLayer(
      {
        id: "river-lines",
        type: "line",
        source: "rivers",
        layout: { "line-cap": "round", "line-join": "round" },
        paint: {
          "line-color": "#2f80ed",
          "line-width": ["interpolate", ["linear"], ["zoom"], 2, 0.6, 6, 2.2, 10, 3.5],
          "line-opacity": 0.9,
        },
      },
      beforeWonder
    );
    this.map.addLayer(
      {
        id: "river-hit",
        type: "line",
        source: "rivers",
        layout: { "line-cap": "round", "line-join": "round" },
        paint: {
          "line-color": "#2f80ed",
          "line-width": ["interpolate", ["linear"], ["zoom"], 2, 10, 6, 14, 10, 18],
          "line-opacity": 0.001,
        },
      },
      beforeWonder
    );
    if (!this._riverBound) {
      this.map.on("mouseenter", "river-hit", () => {
        this.map.getCanvas().style.cursor = "pointer";
      });
      this.map.on("mouseleave", "river-hit", () => {
        this.map.getCanvas().style.cursor = "";
      });
      this._riverBound = true;
    }
    this.map.addLayer(
      {
        id: "river-labels",
        type: "symbol",
        source: "rivers",
        minzoom: 3,
        layout: {
          "text-field": ["coalesce", ["get", "nameZh"], ["get", "name"]],
          "text-font": ["Noto Sans Italic"],
          "text-size": ["interpolate", ["linear"], ["zoom"], 3, 9, 8, 12],
          "text-max-angle": 30,
          "symbol-placement": "line",
          "text-padding": 2,
        },
        paint: {
          "text-color": "#1d4ed8",
          "text-halo-color": "rgba(255,255,255,0.9)",
          "text-halo-width": 1.1,
        },
      },
      beforeWonder
    );
    this.setRiversVisible(this.riversVisible);
  }

  setSelectedBasins(ids) {
    this.selectedBasinIds = [...new Set((ids || []).map(String))];
    const source = this.map.getSource("selected-basins");
    if (!source) return;
    const wanted = new Set(this.selectedBasinIds);
    const features = this.riverBasinFeatures.filter((feature) =>
      wanted.has(String(feature.properties?.basinId))
    );
    source.setData({ type: "FeatureCollection", features });
  }

  clearSelectedBasins() {
    this.setSelectedBasins([]);
  }

  setRiversVisible(visible) {
    this.riversVisible = visible;
    if (!visible) this.clearSelectedBasins();
    if (!this.map.getLayer("river-lines")) return;
    const value = visible ? "visible" : "none";
    for (const id of RIVER_LAYER_IDS) {
      if (this.map.getLayer(id)) this.map.setLayoutProperty(id, "visibility", value);
    }
  }

  async setElevation(visible, opacity = 0.65) {
    await this.ready;
    if (!this.elevationId || !this.map.getLayer(this.elevationId)) return false;
    this.map.setLayoutProperty(this.elevationId, "visibility", visible ? "visible" : "none");
    this.map.setPaintProperty(this.elevationId, "raster-opacity", opacity);
    this.elevationEnabled = visible;
    return true;
  }

  async setElevationOpacity(opacity) {
    await this.ready;
    if (!this.elevationId || !this.map.getLayer(this.elevationId)) return false;
    this.map.setPaintProperty(this.elevationId, "raster-opacity", opacity);
    return true;
  }

  async setWeatherVisible(id, visible) {
    await this.ready;
    const layerId = `${WEATHER_PREFIX}${id}`;
    if (!this.map.getLayer(layerId)) return;
    this.map.setLayoutProperty(layerId, "visibility", visible ? "visible" : "none");
  }

  async setWeatherOpacity(id, opacity) {
    await this.ready;
    const layerId = `${WEATHER_PREFIX}${id}`;
    if (!this.map.getLayer(layerId)) return;
    this.map.setPaintProperty(layerId, "raster-opacity", opacity);
  }

  async setRadarVisible(visible, tileUrl, opacity = 0.7) {
    await this.ready;
    const exists = Boolean(this.map.getSource(RADAR_ID));
    if (!visible) {
      if (this.map.getLayer(RADAR_ID)) this.map.removeLayer(RADAR_ID);
      if (this.map.getSource(RADAR_ID)) this.map.removeSource(RADAR_ID);
      return;
    }
    if (!tileUrl) return;
    if (!exists) {
      this.map.addSource(RADAR_ID, {
        type: "raster",
        tiles: [tileUrl],
        tileSize: 256,
        attribution: "RainViewer",
      });
      this.map.addLayer({
        id: RADAR_ID,
        type: "raster",
        source: RADAR_ID,
        paint: {
          "raster-opacity": opacity,
          "raster-fade-duration": 0,
        },
      });
    } else {
      const source = this.map.getSource(RADAR_ID);
      source.setTiles([tileUrl]);
      if (this.map.getLayer(RADAR_ID)) {
        this.map.setPaintProperty(RADAR_ID, "raster-opacity", opacity);
      }
    }
  }

  async setRadarFrame(tileUrl) {
    await this.ready;
    const source = this.map.getSource(RADAR_ID);
    if (source && tileUrl) source.setTiles([tileUrl]);
  }

  async setRadarOpacity(opacity) {
    await this.ready;
    if (this.map.getLayer(RADAR_ID)) {
      this.map.setPaintProperty(RADAR_ID, "raster-opacity", opacity);
    }
  }

  async setStreetview(images) {
    await this.ready;
    const features = (images || [])
      .filter((image) => image.lat !== null && image.lon !== null)
      .map((image) => ({
        type: "Feature",
        geometry: { type: "Point", coordinates: [image.lon, image.lat] },
        properties: {
          id: image.id,
          thumb: image.thumb,
          captured: image.captured,
        },
      }));
    const data = { type: "FeatureCollection", features };
    if (!this.map.getSource("streetview")) {
      this.map.addSource("streetview", { type: "geojson", data });
      this.map.addLayer({
        id: "streetview-points",
        type: "circle",
        source: "streetview",
        paint: {
          "circle-radius": 6,
          "circle-color": "#0b6bcb",
          "circle-stroke-color": "#ffffff",
          "circle-stroke-width": 2,
          "circle-opacity": 0.95,
        },
      });
      if (!this._svBound) {
        this.map.on("click", "streetview-points", (event) => {
          const feature = event.features?.[0];
          if (feature) this.onStreetviewClick?.(feature.properties.id);
        });
        this.map.on("mouseenter", "streetview-points", () => {
          this.map.getCanvas().style.cursor = "pointer";
        });
        this.map.on("mouseleave", "streetview-points", () => {
          this.map.getCanvas().style.cursor = "";
        });
        this._svBound = true;
      }
    } else {
      this.map.getSource("streetview").setData(data);
    }
  }

  async clearStreetview() {
    await this.ready;
    if (this.map.getLayer("streetview-points")) {
      this.map.removeLayer("streetview-points");
    }
    if (this.map.getSource("streetview")) {
      this.map.removeSource("streetview");
    }
  }

  flyTo(lat, lon, zoom = 9) {
    this.map.flyTo({ center: [lon, lat], zoom, duration: 1300, essential: true });
  }

  jumpTo(lat, lon, zoom = 9) {
    this.map.jumpTo({ center: [lon, lat], zoom });
  }

  setMarker(lat, lon) {
    if (!this.marker) {
      this.marker = new maplibregl.Marker({ color: "#0b6bcb" });
    }
    this.marker.setLngLat([lon, lat]).addTo(this.map);
  }

  getCenter() {
    const center = this.map.getCenter();
    return { lat: center.lat, lon: center.lng };
  }

  getZoom() {
    return this.map.getZoom();
  }

  getBounds() {
    return this.map.getBounds();
  }

  resize() {
    this.map.resize();
  }
}
