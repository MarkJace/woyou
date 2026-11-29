/* 数据源健康面板：状态、延迟、最近错误，并在当前底图失效时自动降级。 */

const CATEGORY_LABELS = {
  base: "底图",
  weather: "天气",
  reference: "内部",
  terrain: "地形",
  overlay: "叠加",
};

export class HealthPanel {
  constructor(options) {
    this.fetchJSON = options.fetchJSON;
    this.onSelect = options.onSelect;
    this.onDegrade = options.onDegrade;
    this.getBase = options.getBase;
    this.toast = options.toast;

    this.el = document.getElementById("health-panel");
    this.listEl = document.getElementById("health-list");
    this.summaryEl = document.getElementById("health-summary");
    this.timeEl = document.getElementById("health-time");
    this.data = null;
    this.loading = false;
    this._tried = new Set();

    document.getElementById("health-close").addEventListener("click", () => this.close());
    document
      .getElementById("health-refresh")
      .addEventListener("click", () => this.refresh({ force: true }));
    this.listEl.addEventListener("click", (event) => {
      const button = event.target.closest("[data-use]");
      if (button) this.onSelect(button.dataset.use);
    });
  }

  toggle() {
    if (this.el.classList.contains("hidden")) this.open();
    else this.close();
  }

  open() {
    this.el.classList.remove("hidden");
    this.refresh({ force: true });
  }

  close() {
    this.el.classList.add("hidden");
  }

  async refresh({ force = false, silent = false } = {}) {
    if (this.loading) return this.data;
    this.loading = true;
    try {
      const suffix = force ? "?refresh=1" : "";
      this.data = await this.fetchJSON(`/api/v1/health${suffix}`);
      this.render();
      this.applyDownStates();
      this.maybeDegrade();
      return this.data;
    } catch (error) {
      if (!silent) this.toast("健康检查失败，请稍后再试");
      this.summaryEl.textContent = "检查失败";
      console.error(error);
      return this.data;
    } finally {
      this.loading = false;
    }
  }

  render() {
    if (!this.data) return;
    const { summary, sources, checked_at: checkedAt } = this.data;
    if (summary && summary.total) {
      this.summaryEl.textContent = `${summary.ok} / ${summary.total} 个数据源可用`;
    } else {
      this.summaryEl.textContent = "暂无检查结果";
    }
    this.timeEl.textContent = checkedAt
      ? `检查于 ${new Date(checkedAt).toLocaleTimeString("zh-CN", { hour: "2-digit", minute: "2-digit" })}`
      : "—";

    const visible = (sources || []).filter((item) => !item.internal);
    const internal = (sources || []).filter((item) => item.internal);
    this.listEl.replaceChildren();

    if (!visible.length) {
      const empty = document.createElement("p");
      empty.className = "hint";
      empty.textContent = "没有可检查的数据源。";
      this.listEl.append(empty);
    }
    for (const item of visible) this.listEl.append(this.row(item));

    if (internal.length) {
      const details = document.createElement("details");
      details.className = "health-internal";
      const summaryEl = document.createElement("summary");
      summaryEl.textContent = `内部源 · ${internal.filter((item) => item.ok).length}/${internal.length} 可用`;
      details.append(summaryEl);
      for (const item of internal) details.append(this.row(item, true));
      this.listEl.append(details);
    }
  }

  row(item, internal = false) {
    const row = document.createElement("div");
    row.className = `health-row${item.ok ? " ok" : " bad"}`;
    row.dataset.id = item.id;

    const dot = document.createElement("i");
    dot.className = "health-dot";
    const text = document.createElement("div");
    text.className = "health-text";
    const name = document.createElement("strong");
    name.textContent = item.name || item.id;
    const meta = document.createElement("span");
    const bits = [CATEGORY_LABELS[item.category] || item.category || "源"];
    if (item.latency_ms !== null && item.latency_ms !== undefined) {
      bits.push(`${Math.round(item.latency_ms)} ms`);
    }
    if (item.error) bits.push(item.error);
    meta.textContent = bits.join(" · ");
    meta.title = item.error || meta.textContent;
    text.append(name, meta);

    row.append(dot, text);
    if (!internal && item.category === "base") {
      const use = document.createElement("button");
      use.type = "button";
      use.className = "ghost-btn tiny";
      use.dataset.use = item.id;
      use.textContent = "使用";
      row.append(use);
    }
    return row;
  }

  applyDownStates() {
    if (!this.data) return;
    const byId = new Map((this.data.sources || []).map((item) => [item.id, item]));
    for (const element of document.querySelectorAll(
      "#base-list .layer-item, #weather-list .layer-item, #env-list .layer-item"
    )) {
      const item = byId.get(element.dataset.id);
      if (!item) continue;
      element.classList.toggle("down", item.ok === false);
      if (item.ok === false) {
        element.title = `当前不可用${item.error ? `：${item.error}` : ""}`;
      } else {
        element.removeAttribute("title");
      }
    }
  }

  maybeDegrade() {
    if (!this.data?.sources?.length) return;
    const current = this.data.sources.find((item) => item.id === this.getBase());
    if (!current || current.ok !== false || this._tried.has(current.id)) return;
    this._tried.add(current.id);
    const candidates = this.data.sources.filter(
      (item) => item.ok && item.category === "base" && !item.group && !item.internal
    );
    const fallback =
      candidates.find((item) => item.id === "osm") ||
      candidates.find((item) => item.id === "esri-imagery") ||
      candidates[0];
    if (fallback) this.onDegrade(fallback, current);
  }

  summary() {
    const summary = this.data?.summary;
    if (!summary || !summary.total) return null;
    return summary;
  }
}
