/* 收藏与足迹侧栏：CRUD、搜索/排序/批量删除、GeoJSON 导入导出、足迹记录。 */

const MAX_TITLE = 120;

function coordLabel(lat, lon) {
  return `${Math.abs(lat).toFixed(3)}°${lat >= 0 ? "N" : "S"}, ${Math.abs(lon).toFixed(3)}°${lon >= 0 ? "E" : "W"}`;
}

function displayTitle(item) {
  return item.title || coordLabel(item.lat, item.lon);
}

function timeLabel(value) {
  if (!value) return "";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return String(value).slice(0, 16).replace("T", " ");
  return date.toLocaleString("zh-CN", {
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
  });
}

async function requestJSON(url, options = {}) {
  const response = await fetch(url, options);
  if (!response.ok) {
    let message = `HTTP ${response.status}`;
    try {
      const body = await response.json();
      message = body.detail || body.message || message;
    } catch {
      /* 非 JSON 错误体 */
    }
    throw new Error(message);
  }
  if (response.status === 204) return null;
  return response.json();
}

export class BookmarksPanel {
  constructor(options) {
    this.getView = options.getView;
    this.locate = options.locate;
    this.getLabel = options.getLabel;
    this.toast = options.toast;
    this.shouldRecord = options.shouldRecord || (() => true);

    this.el = document.getElementById("bookmarks-panel");
    this.listEl = document.getElementById("bm-list");
    this.visitEl = document.getElementById("visit-list");
    this.emptyEl = document.getElementById("bm-empty");
    this.formEl = document.getElementById("bm-form");
    this.titleEl = document.getElementById("bm-title");
    this.noteEl = document.getElementById("bm-note");
    this.countEl = document.getElementById("bm-count");
    this.visitCountEl = document.getElementById("visit-count");
    this.searchEl = document.getElementById("bm-search");
    this.sortEl = document.getElementById("bm-sort");
    this.selectAllEl = document.getElementById("bm-select-all");
    this.deleteSelectedEl = document.getElementById("bm-delete-selected");
    this.selectedCountEl = document.getElementById("bm-selected-count");
    this.tab = "bookmarks";
    this.bookmarks = [];
    this.visits = [];
    this.selected = new Set();
    this.query = "";
    this.sort = "new";
    this.editing = null;
    this.loading = false;
    this._visitTimer = null;

    this.bind();
  }

  bind() {
    document.getElementById("bookmarks-close").addEventListener("click", () => this.close());
    document.getElementById("bookmarks-btn").addEventListener("click", () => this.toggle());
    document.getElementById("bm-add").addEventListener("click", () => this.startAdd());
    document.getElementById("bm-cancel").addEventListener("click", () => this.cancelForm());
    document.getElementById("bm-export").addEventListener("click", () => this.exportGeoJSON());
    document.getElementById("bm-import").addEventListener("click", () => {
      document.getElementById("bm-file").click();
    });
    document.getElementById("bm-file").addEventListener("change", (event) => {
      const file = event.target.files?.[0];
      event.target.value = "";
      if (file) this.importGeoJSON(file);
    });
    document.getElementById("visit-clear").addEventListener("click", () => this.clearVisits());

    this.searchEl.addEventListener("input", () => {
      this.query = this.searchEl.value;
      this.selected.clear();
      this.render();
    });
    this.sortEl.addEventListener("change", () => {
      this.sort = this.sortEl.value;
      this.render();
    });
    this.selectAllEl.addEventListener("change", () => this.toggleSelectAll());
    this.deleteSelectedEl.addEventListener("click", () => this.removeSelected());

    this.formEl.addEventListener("submit", (event) => {
      event.preventDefault();
      this.saveForm();
    });

    for (const button of document.querySelectorAll("[data-bm-tab]")) {
      button.addEventListener("click", () => this.setTab(button.dataset.bmTab));
    }

    this.listEl.addEventListener("click", (event) => this.handleListClick(event));
    this.listEl.addEventListener("change", (event) => {
      const box = event.target.closest("[data-select-id]");
      if (!box) return;
      const id = Number(box.dataset.selectId);
      if (box.checked) this.selected.add(id);
      else this.selected.delete(id);
      this.updateSelection();
    });
    this.visitEl.addEventListener("click", (event) => {
      const row = event.target.closest("[data-visit-lat]");
      if (!row) return;
      this.locate({
        lat: Number(row.dataset.visitLat),
        lon: Number(row.dataset.visitLon),
        zoom: Number(row.dataset.visitZoom) || 10,
      });
    });
  }

  toggle(force) {
    const open = typeof force === "boolean" ? force : this.el.classList.contains("hidden");
    if (open) this.open();
    else this.close();
  }

  open() {
    document.getElementById("export-panel")?.classList.add("hidden");
    document.getElementById("export-btn")?.classList.remove("active");
    document.getElementById("export-btn")?.setAttribute("aria-pressed", "false");
    const layers = document.getElementById("layer-panel");
    layers?.classList.remove("open");
    document.getElementById("layers-btn")?.setAttribute("aria-expanded", "false");
    document.getElementById("nature-panel")?.classList.add("hidden");
    document.getElementById("nature-btn")?.setAttribute("aria-expanded", "false");
    this.el.classList.remove("hidden");
    document.getElementById("bookmarks-btn").classList.add("active");
    this.reload();
  }

  close() {
    this.el.classList.add("hidden");
    document.getElementById("bookmarks-btn").classList.remove("active");
    this.cancelForm();
  }

  async reload() {
    if (this.loading) return;
    this.loading = true;
    try {
      const [bookmarkData, visitData] = await Promise.all([
        requestJSON("/api/v1/bookmarks"),
        requestJSON("/api/v1/visits?limit=100"),
      ]);
      this.bookmarks = bookmarkData.bookmarks || [];
      this.visits = visitData.visits || [];
      const ids = new Set(this.bookmarks.map((item) => item.id));
      this.selected = new Set([...this.selected].filter((id) => ids.has(id)));
      this.render();
    } catch (error) {
      this.toast("收藏加载失败，请稍后再试");
      console.error(error);
    } finally {
      this.loading = false;
    }
  }

  setTab(tab) {
    this.tab = tab;
    for (const button of document.querySelectorAll("[data-bm-tab]")) {
      const active = button.dataset.bmTab === tab;
      button.classList.toggle("active", active);
      button.setAttribute("aria-selected", String(active));
    }
    this.listEl.classList.toggle("hidden", tab !== "bookmarks");
    this.visitEl.classList.toggle("hidden", tab !== "visits");
    document.getElementById("visit-actions").classList.toggle("hidden", tab !== "visits");
    document.getElementById("bm-tools").classList.toggle("hidden", tab !== "bookmarks");
    this.renderEmpty();
  }

  visibleBookmarks() {
    const query = this.query.trim().toLowerCase();
    const items = this.bookmarks.filter((item) => {
      if (!query) return true;
      const haystack = [item.title || "", item.note || "", coordLabel(item.lat, item.lon)]
        .join(" ")
        .toLowerCase();
      return haystack.includes(query);
    });
    const created = (item) => String(item.created_at || "");
    const sorted = [...items];
    if (this.sort === "old") {
      sorted.sort((a, b) => created(a).localeCompare(created(b)) || a.id - b.id);
    } else if (this.sort === "title") {
      sorted.sort((a, b) => displayTitle(a).localeCompare(displayTitle(b), "zh-Hans-CN"));
    } else {
      sorted.sort((a, b) => created(b).localeCompare(created(a)) || b.id - a.id);
    }
    return sorted;
  }

  render() {
    this.countEl.textContent = String(this.bookmarks.length);
    this.visitCountEl.textContent = String(this.visits.length);
    this.listEl.replaceChildren();
    this.visitEl.replaceChildren();

    for (const item of this.visibleBookmarks()) {
      this.listEl.append(this.bookmarkRow(item));
    }
    for (const item of this.visits) {
      this.visitEl.append(this.visitRow(item));
    }
    this.updateSelection();
    this.renderEmpty();
  }

  renderEmpty() {
    const showing = this.tab === "bookmarks" ? this.visibleBookmarks() : this.visits;
    this.emptyEl.classList.toggle("hidden", showing.length > 0);
    if (this.tab === "bookmarks" && this.bookmarks.length && !showing.length) {
      this.emptyEl.textContent = "没有匹配的收藏。换个关键词试试。";
    } else {
      this.emptyEl.textContent =
        this.tab === "bookmarks"
          ? "还没有收藏。把喜欢的视角存下来吧。"
          : "还没有足迹。平稳地逛一会儿，这里会自动记录。";
    }
  }

  bookmarkRow(item) {
    const row = document.createElement("div");
    row.className = "bm-row";
    row.dataset.id = String(item.id);

    const check = document.createElement("input");
    check.type = "checkbox";
    check.className = "bm-check";
    check.dataset.selectId = String(item.id);
    check.checked = this.selected.has(item.id);
    check.setAttribute("aria-label", `选择收藏 ${displayTitle(item)}`);

    const main = document.createElement("button");
    main.type = "button";
    main.className = "bm-main";
    main.dataset.action = "locate";
    const title = document.createElement("strong");
    title.textContent = displayTitle(item);
    const meta = document.createElement("span");
    meta.textContent = `z ${Number(item.zoom).toFixed(1)} · ${timeLabel(item.created_at)}`;
    main.append(title, meta);
    if (item.note) {
      const note = document.createElement("p");
      note.className = "bm-note";
      note.textContent = item.note;
      main.append(note);
    }

    const actions = document.createElement("div");
    actions.className = "bm-row-actions";
    const edit = document.createElement("button");
    edit.type = "button";
    edit.className = "icon-btn small";
    edit.textContent = "✎";
    edit.title = "编辑";
    edit.dataset.action = "edit";
    const remove = document.createElement("button");
    remove.type = "button";
    remove.className = "icon-btn small";
    remove.textContent = "✕";
    remove.title = "删除";
    remove.dataset.action = "remove";
    actions.append(edit, remove);

    row.append(check, main, actions);
    return row;
  }

  visitRow(item) {
    const row = document.createElement("button");
    row.type = "button";
    row.className = "bm-row visit-row";
    row.dataset.visitLat = String(item.lat);
    row.dataset.visitLon = String(item.lon);
    row.dataset.visitZoom = String(item.zoom);
    const title = document.createElement("strong");
    title.textContent = coordLabel(item.lat, item.lon);
    const meta = document.createElement("span");
    meta.textContent = `z ${Number(item.zoom).toFixed(1)} · ${timeLabel(item.visited_at)}`;
    row.append(title, meta);
    return row;
  }

  handleListClick(event) {
    if (event.target.closest("input[type=checkbox]")) return;
    const row = event.target.closest(".bm-row");
    if (!row) return;
    const id = Number(row.dataset.id);
    const item = this.bookmarks.find((bookmark) => bookmark.id === id);
    if (!item) return;
    const action = event.target.closest("[data-action]")?.dataset.action;
    if (action === "remove") {
      this.remove(item);
    } else if (action === "edit") {
      this.startAdd(item);
    } else {
      this.locate({ lat: item.lat, lon: item.lon, zoom: item.zoom || 10 });
    }
  }

  updateSelection() {
    const visible = this.visibleBookmarks();
    const selectedVisible = visible.filter((item) => this.selected.has(item.id)).length;
    this.deleteSelectedEl.disabled = this.selected.size === 0;
    this.deleteSelectedEl.textContent = this.selected.size
      ? `删除所选 (${this.selected.size})`
      : "删除所选";
    this.selectAllEl.checked = visible.length > 0 && selectedVisible === visible.length;
    this.selectAllEl.indeterminate = selectedVisible > 0 && selectedVisible < visible.length;
    this.selectedCountEl.textContent = this.selected.size ? `已选 ${this.selected.size}` : "";
  }

  toggleSelectAll() {
    const visible = this.visibleBookmarks();
    const allSelected = visible.length > 0 && visible.every((item) => this.selected.has(item.id));
    for (const item of visible) {
      if (allSelected) this.selected.delete(item.id);
      else this.selected.add(item.id);
    }
    this.render();
  }

  async removeSelected() {
    const ids = [...this.selected];
    if (!ids.length) return;
    if (window.confirm && !window.confirm(`删除所选 ${ids.length} 个收藏？`)) return;
    try {
      const result = await requestJSON("/api/v1/bookmarks/bulk-delete", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ids }),
      });
      this.selected.clear();
      this.toast(`已删除 ${result.deleted} 个收藏`);
      await this.reload();
    } catch (error) {
      this.toast(`删除失败：${error.message}`);
    }
  }

  startAdd(item = null) {
    this.editing = item;
    this.formEl.classList.remove("hidden");
    this.titleEl.value = item ? item.title : this.getLabel() || "";
    this.noteEl.value = item ? item.note : "";
    this.titleEl.focus();
    this.titleEl.select();
  }

  cancelForm() {
    this.editing = null;
    this.formEl.classList.add("hidden");
    this.titleEl.value = "";
    this.noteEl.value = "";
  }

  async saveForm() {
    const view = this.getView();
    const title = this.titleEl.value.trim().slice(0, MAX_TITLE);
    const note = this.noteEl.value.trim();
    if (!view) return;
    const payload = this.editing
      ? { title: title || coordLabel(this.editing.lat, this.editing.lon), note }
      : {
          lat: view.lat,
          lon: view.lon,
          zoom: view.zoom,
          title: title || coordLabel(view.lat, view.lon),
          note,
        };
    try {
      if (this.editing) {
        await requestJSON(`/api/v1/bookmarks/${this.editing.id}`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(payload),
        });
        this.toast("收藏已更新");
      } else {
        await requestJSON("/api/v1/bookmarks", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(payload),
        });
        this.toast("已收藏当前视角");
      }
      this.cancelForm();
      await this.reload();
    } catch (error) {
      this.toast(`保存失败：${error.message}`);
    }
  }

  async remove(item) {
    if (window.confirm && !window.confirm(`删除收藏「${displayTitle(item)}」？`)) {
      return;
    }
    try {
      await requestJSON(`/api/v1/bookmarks/${item.id}`, { method: "DELETE" });
      this.selected.delete(item.id);
      this.toast("收藏已删除");
      await this.reload();
    } catch (error) {
      this.toast(`删除失败：${error.message}`);
    }
  }

  async exportGeoJSON() {
    try {
      const response = await fetch("/api/v1/bookmarks/export");
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      const blob = await response.blob();
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = "woyou-bookmarks.geojson";
      document.body.append(link);
      link.click();
      link.remove();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      this.toast(`已导出 ${this.bookmarks.length} 个收藏`);
    } catch (error) {
      this.toast(`导出失败：${error.message}`);
    }
  }

  async importGeoJSON(file) {
    try {
      const text = await file.text();
      const payload = JSON.parse(text);
      const result = await requestJSON("/api/v1/bookmarks/import", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const parts = [`导入 ${result.imported} 个收藏`];
      if (result.duplicates) parts.push(`${result.duplicates} 个已存在`);
      if (result.skipped) parts.push(`${result.skipped} 个格式无效`);
      this.toast(parts.join("，"));
      await this.reload();
    } catch (error) {
      this.toast(`导入失败：${error.message}`);
    }
  }

  /** 地图停稳后记录足迹；同一个位置 5 分钟内只保留一条。 */
  recordVisit(lat, lon, zoom) {
    if (!this.shouldRecord()) return;
    clearTimeout(this._visitTimer);
    this._visitTimer = setTimeout(async () => {
      try {
        const data = await requestJSON("/api/v1/visits", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ lat, lon, zoom }),
        });
        if (!data?.visit || data.visit.deduped) return;
        this.visits.unshift(data.visit);
        this.visits = this.visits.slice(0, 100);
        this.visitCountEl.textContent = String(this.visits.length);
        if (!this.el.classList.contains("hidden")) {
          this.visitEl.prepend(this.visitRow(data.visit));
          this.renderEmpty();
        }
      } catch {
        /* 足迹记录失败不打扰用户 */
      }
    }, 2200);
  }

  async clearVisits() {
    if (window.confirm && !window.confirm("清除全部足迹记录？")) return;
    try {
      const result = await requestJSON("/api/v1/visits", { method: "DELETE" });
      this.visits = [];
      this.render();
      this.toast(`已清除 ${result.deleted} 条足迹`);
    } catch (error) {
      this.toast(`清除失败：${error.message}`);
    }
  }
}
