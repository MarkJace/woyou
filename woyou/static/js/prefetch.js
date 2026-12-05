/* 视口预取：地图停稳后，把当前视野附近的瓦片提前交给后端缓存。
 *
 * 只负责节流与取消；是否真的抓取、抓多少张由服务端决定。
 * 预取失败不打扰用户，避免在弱网下制造额外提示。
 */
const DEBOUNCE_MS = 700;
const MAX_ZOOM = 16;

export class PrefetchScheduler {
  constructor(options = {}) {
    this.getSources = options.getSources || (() => []);
    this.enabled = options.enabled !== false;
    this.pending = null;
    this.timer = null;
    this.controller = null;
    this.last = null;
  }

  setEnabled(enabled) {
    this.enabled = Boolean(enabled);
    if (this.enabled) return;
    clearTimeout(this.timer);
    this.timer = null;
    this.pending = null;
    this.controller?.abort();
    this.controller = null;
  }

  schedule(bounds, zoom) {
    if (!this.enabled || !bounds || !(zoom > 0)) return;
    const west = bounds.getWest();
    const south = bounds.getSouth();
    const east = bounds.getEast();
    const north = bounds.getNorth();
    if (![west, south, east, north].every(Number.isFinite)) return;
    if (west >= east || south >= north) return;
    this.pending = { west, south, east, north, zoom };
    clearTimeout(this.timer);
    this.timer = setTimeout(() => this.run(), DEBOUNCE_MS);
  }

  async run() {
    if (!this.enabled || !this.pending) return;
    const target = this.pending;
    this.pending = null;
    if (target.zoom > MAX_ZOOM) return;
    const sources = [...new Set(this.getSources())].filter(Boolean).slice(0, 4);
    if (!sources.length) return;

    this.controller?.abort();
    const controller = new AbortController();
    this.controller = controller;
    try {
      const response = await fetch("/api/v1/prefetch", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...target, sources }),
        signal: controller.signal,
      });
      if (response.ok) this.last = await response.json();
    } catch (error) {
      if (error.name !== "AbortError") {
        console.debug("视口预取已跳过：", error.message);
      }
    } finally {
      if (this.controller === controller) this.controller = null;
    }
  }
}
