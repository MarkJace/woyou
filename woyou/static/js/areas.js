/* 自然地理面图层的元数据与详情字段。
 *
 * 每个条目对应一个 GeoJSON 数据文件；app.js 只负责通用的加载、开关与详情卡。
 * 修改本文件或新增图层时，记得同步更新 app.js import 的 ?v= 版本号。
 */
const km2 = (value) => `${Number(value).toLocaleString("zh-CN")} km²`;

export const AREA_LAYERS = {
  basins: {
    file: "/static/data/basins.json",
    noun: "盆地",
    badge: "盆地",
    kicker: "世界盆地",
    mark: "▽",
    fillColor: "#0f766e",
    lineColor: "#0f766e",
    labelColor: "#134e4a",
    countAttr: "data-basin-count",
    sourceText: "数据：世界主要盆地清单（编辑整理）",
    facts: (item) => [
      ["类型", item.type],
      ["面积", km2(item.areaKm2)],
      ["平均海拔", `${Number(item.elevationM).toLocaleString("zh-CN")} m`],
      ["主要河流", item.rivers],
      ["国家/地区", item.location],
    ],
  },
  deserts: {
    file: "/static/data/deserts.json",
    noun: "沙漠",
    badge: "沙漠",
    kicker: "世界沙漠",
    mark: "☼",
    fillColor: "#d97706",
    lineColor: "#b45309",
    labelColor: "#78350f",
    countAttr: "data-desert-count",
    sourceText: "数据：世界主要沙漠清单（编辑整理）",
    facts: (item) => [
      ["类型", item.type],
      ["面积", km2(item.areaKm2)],
      ["年降水量", `${Number(item.rainfallMm).toLocaleString("zh-CN")} mm`],
      ["国家/地区", item.location],
    ],
  },
  rainforests: {
    file: "/static/data/rainforests.json",
    noun: "雨林",
    badge: "雨林",
    kicker: "世界雨林",
    mark: "♣",
    fillColor: "#15803d",
    lineColor: "#166534",
    labelColor: "#14532d",
    countAttr: "data-rainforest-count",
    sourceText: "数据：世界主要雨林清单（编辑整理）",
    facts: (item) => [
      ["类型", item.type],
      ["面积", km2(item.areaKm2)],
      ["气候", item.climate],
      ["分布", item.location],
    ],
  },
  grasslands: {
    file: "/static/data/grasslands.json",
    noun: "草原",
    badge: "草原",
    kicker: "世界草原",
    mark: "≋",
    fillColor: "#a3a300",
    lineColor: "#a16207",
    labelColor: "#3f3f00",
    countAttr: "data-grassland-count",
    sourceText: "数据：世界主要草原清单（编辑整理）",
    facts: (item) => [
      ["类型", item.type],
      ["面积", km2(item.areaKm2)],
      ["气候", item.climate],
      ["分布", item.location],
    ],
  },
  permafrost: {
    file: "/static/data/permafrost.json",
    noun: "冻土",
    badge: "冻土",
    kicker: "世界冻土",
    mark: "❄",
    fillColor: "#0ea5e9",
    lineColor: "#0369a1",
    labelColor: "#0c4a6e",
    countAttr: "data-permafrost-count",
    sourceText: "数据：世界主要冻土清单（编辑整理）",
    facts: (item) => [
      ["类型", item.type],
      ["面积", km2(item.areaKm2)],
      ["年均地温", `${Number(item.meanTempC).toLocaleString("zh-CN")} °C`],
      ["分布", item.location],
    ],
  },
};

export const AREA_IDS = Object.keys(AREA_LAYERS);
