/* 年度影像时间轴：在 EOX Sentinel-2 年度无云合成之间切换。 */

function yearOf(source) {
  const match = /-(\d{4})$/.exec(source.id || "");
  if (match) return Number(match[1]);
  const matchName = /(\d{4})/.exec(source.name || "");
  return matchName ? Number(matchName[1]) : 0;
}

export class YearTimeline {
  constructor(options) {
    this.sources = (options.sources || [])
      .filter((source) => source.group === "annual")
      .map((source) => ({ ...source, year: yearOf(source) }))
      .filter((source) => source.year)
      .sort((a, b) => a.year - b.year);
    this.onChange = options.onChange;
    this.section = document.getElementById("annual-section");
    this.range = document.getElementById("annual-range");
    this.yearEl = document.getElementById("annual-year");
    this.ticksEl = document.getElementById("annual-ticks");
    this.playBtn = document.getElementById("annual-play");
    this.timer = null;
    this.debounce = null;

    if (!this.section || !this.range || !this.sources.length) {
      this.section?.classList.add("hidden");
      return;
    }

    this.range.min = "0";
    this.range.max = String(this.sources.length - 1);
    this.range.step = "1";
    this.renderTicks();
    this.bind();
    this.setCurrent(options.currentId);
  }

  bind() {
    this.range.addEventListener("input", () => {
      this.stop();
      const index = Number(this.range.value);
      this.updateLabel(index);
      clearTimeout(this.debounce);
      this.debounce = setTimeout(() => this.onChange(this.sources[index].id), 160);
    });
    this.playBtn.addEventListener("click", () => {
      if (this.timer) this.stop();
      else this.play();
    });
  }

  renderTicks() {
    if (!this.ticksEl) return;
    this.ticksEl.replaceChildren();
    for (const source of this.sources) {
      const tick = document.createElement("span");
      tick.textContent = String(source.year);
      this.ticksEl.append(tick);
    }
  }

  updateLabel(index) {
    const source = this.sources[index];
    if (!source) return;
    this.yearEl.textContent = String(source.year);
    for (const [i, tick] of [...this.ticksEl.children].entries()) {
      tick.classList.toggle("active", i === index);
    }
  }

  setCurrent(id) {
    if (!this.section || !this.sources.length) return;
    const index = this.sources.findIndex((source) => source.id === id);
    if (index < 0) {
      this.section.classList.remove("active");
      this.yearEl.textContent = "—";
      return;
    }
    this.section.classList.add("active");
    this.range.value = String(index);
    this.updateLabel(index);
  }

  play() {
    if (this.timer || !this.sources.length) return;
    this.playBtn.textContent = "⏸ 暂停";
    let index = Number(this.range.value);
    this.timer = setInterval(() => {
      index = (index + 1) % this.sources.length;
      this.range.value = String(index);
      this.updateLabel(index);
      this.onChange(this.sources[index].id);
    }, 1500);
  }

  stop() {
    if (this.timer) {
      clearInterval(this.timer);
      this.timer = null;
    }
    if (this.playBtn) this.playBtn.textContent = "▶ 播放";
  }
}
