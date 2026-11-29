/* 卷帘对比：左侧为当前底图，右侧为独立 MapLibre 实例，拖动分隔线比较。 */

const maplibregl = window.maplibregl;

export class CompareView {
  constructor(options) {
    this.map = options.map;
    this.sources = options.sources || [];
    this.container = document.getElementById("compare-map");
    this.divider = document.getElementById("compare-divider");
    this.rightMap = null;
    this.rightId = null;
    this.enabled = false;
    this.position = 50;
    this._lock = false;
    this._dragging = false;
    this._bindDivider();
    window.addEventListener("resize", () => this.rightMap?.resize());
  }

  _source(id) {
    return this.sources.find((source) => source.id === id);
  }

  _style(id) {
    const source = this._source(id);
    if (!source) return { version: 8, sources: {}, layers: [] };
    return {
      version: 8,
      sources: {
        compare: {
          type: "raster",
          tiles: [`/tiles/${id}/{z}/{x}/{y}`],
          tileSize: source.tile_size || 256,
          maxzoom: source.max_zoom || 19,
          attribution: source.attribution || "",
        },
      },
      layers: [
        {
          id: "compare-base",
          type: "raster",
          source: "compare",
          paint: { "raster-opacity": 1, "raster-fade-duration": 0 },
        },
      ],
    };
  }

  enable(rightId) {
    if (!this.container || !this.divider || !maplibregl) return false;
    if (this.enabled) {
      this.setRight(rightId);
      return true;
    }
    const source = this._source(rightId);
    if (!source) return false;

    this.container.classList.remove("hidden");
    this.divider.classList.remove("hidden");
    document.body.classList.add("comparing");
    this.setPosition(50);

    const center = this.map.getCenter();
    this.rightMap = new maplibregl.Map({
      container: this.container,
      style: this._style(rightId),
      center: [center.lng, center.lat],
      zoom: this.map.getZoom(),
      minZoom: 1,
      maxZoom: 19,
      attributionControl: false,
      dragRotate: false,
      pitchWithRotate: false,
    });
    this.rightId = rightId;
    this.enabled = true;
    this._link();
    return true;
  }

  setRight(id) {
    if (!this.enabled || !this.rightMap || id === this.rightId) return;
    if (!this._source(id)) return;
    this.rightId = id;
    this.rightMap.setStyle(this._style(id));
    const center = this.map.getCenter();
    this.rightMap.jumpTo({ center: [center.lng, center.lat], zoom: this.map.getZoom() });
  }

  disable() {
    if (this._onPrimaryMove) {
      this.map.off("move", this._onPrimaryMove);
      this._onPrimaryMove = null;
    }
    if (this.rightMap) {
      if (this._onRightMove) this.rightMap.off("move", this._onRightMove);
      this.rightMap.remove();
      this.rightMap = null;
    }
    this._onRightMove = null;
    this.enabled = false;
    this.rightId = null;
    document.body.classList.remove("comparing");
    document.documentElement.style.removeProperty("--compare-x");
    this.container?.classList.add("hidden");
    this.divider?.classList.add("hidden");
  }

  _link() {
    this._onPrimaryMove = () => {
      if (this._lock || !this.rightMap) return;
      this._lock = true;
      this.rightMap.jumpTo({
        center: this.map.getCenter(),
        zoom: this.map.getZoom(),
      });
      requestAnimationFrame(() => {
        this._lock = false;
      });
    };
    this._onRightMove = () => {
      if (this._lock || !this.rightMap) return;
      this._lock = true;
      this.map.jumpTo({
        center: this.rightMap.getCenter(),
        zoom: this.rightMap.getZoom(),
      });
      requestAnimationFrame(() => {
        this._lock = false;
      });
    };
    this.map.on("move", this._onPrimaryMove);
    this.rightMap.on("move", this._onRightMove);
  }

  setPosition(percent) {
    this.position = Math.max(3, Math.min(97, percent));
    document.documentElement.style.setProperty("--compare-x", `${this.position}%`);
    if (this.divider) {
      this.divider.setAttribute("aria-valuenow", String(Math.round(this.position)));
    }
  }

  _bindDivider() {
    if (!this.divider) return;
    const move = (event) => {
      if (!this._dragging) return;
      const clientX = event.touches?.[0]?.clientX ?? event.clientX;
      this.setPosition((clientX / window.innerWidth) * 100);
    };
    const stop = () => {
      this._dragging = false;
      this.divider.classList.remove("dragging");
    };
    this.divider.addEventListener("pointerdown", (event) => {
      if (!this.enabled) return;
      this._dragging = true;
      this.divider.classList.add("dragging");
      this.divider.setPointerCapture?.(event.pointerId);
      event.preventDefault();
    });
    this.divider.addEventListener("pointermove", move);
    this.divider.addEventListener("pointerup", stop);
    this.divider.addEventListener("pointercancel", stop);
    this.divider.addEventListener("keydown", (event) => {
      if (!this.enabled) return;
      if (event.key === "ArrowLeft") {
        event.preventDefault();
        this.setPosition(this.position - 2);
      } else if (event.key === "ArrowRight") {
        event.preventDefault();
        this.setPosition(this.position + 2);
      }
    });
  }
}
