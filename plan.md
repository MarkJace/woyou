# 卧游 Woyou · 开发计划（v0.10 现状版）

| 项目     | 内容                                                                               |
| -------- | ---------------------------------------------------------------------------------- |
| 文档版本 | v0.10-plan                                                                         |
| 更新日期 | 2026-12-06                                                                         |
| 当前发布 | **v0.10.2**（2026-12-06）                                                          |
| 状态     | v0.10.2 已发布；下一阶段为离线闭环与插件                                           |
| 关联文档 | [README.md](README.md) · [CHANGELOG.md](CHANGELOG.md) · [document.md](document.md) |
| 人力     | 1 人，业余时间（约 10–15 小时/周）                                                 |
| 代码许可 | MIT（数据与影像遵循各自许可）                                                      |

> 本文取代 2026-11-08 的 v0.1 设计稿与历史里程碑。早期计划中的 Alpine/HTMX、Nominatim、Mapillary-only 等假设已被实际实现替代；当前代码与能力以本文第 4、5 节为准。

---

## 0. 一页摘要

卧游已经从一个“多源底图 + 天气”的原型，长成一个本地优先的个人地理探索台：

- 18 个注册数据源：6 个常规底图、8 个 Sentinel-2 年度影像、GIBS 云图、AWS DEM、GIBS 彩色海拔、1 个内部无标识底图；
- 天气、雷达、气温/风场/空气质量、KartaView/Mapillary 街景、全景查看；
- 收藏/足迹、分享链接、年度时间轴、卷帘对比、测量与坐标格式；
- 右侧地点信息栏、城市百科（求闻/百度，Wikidata 兜底）、本地图片代理；
- 151 条世界奇观图层：150 个坐标、8 组彩色标记、点击详情卡；462 条河流线 + 292 个流域面；93 座火山、54 个湖泊、111 条山峰/山脉、28 个盆地、34 个沙漠、13 个雨林、18 个草原、8 个冻土区；
- 3D 地形、山体阴影、NASA GIBS 海拔高度图层、离线 MBTiles 导出、PWA 应用壳；
- TMS / WMTS / `{s}` / 矢量瓦片 / 本地 PMTiles 的配置驱动数据源；
- 瓦片单飞（并发合并）与视口预取，收藏搜索/排序/批量删除，性能预算与瓦片指标；
- 自然地理特征面板：河流、火山、湖泊、山峰/山脉、盆地、沙漠、雨林、草原、冻土统一入口，点/面查看结构化信息；
- 75 个 pytest 用例、jsdom 交互回归、3 项 Playwright 浏览器回归、GitHub Actions 与现代化打包。

v0.9.1 之后不再以“加图层”为主，重点收口三件事：**首屏更快、数据与图片质量更稳、工程与发布更完整**。

---

## 1. 背景

### 1.1 要解决的问题

Google Maps / Google Earth 在国内需要网络代理，探索节奏会被网络反复打断；开放地理数据又散落在几十个门户里：

- **Sentinel-2 / EOX**：10 米级、年度无云合成，适合看地表变化；
- **Landsat**：30 米级，历史长；
- **OpenStreetMap**：全球矢量底图与 POI，ODbL；
- **NASA GIBS**：每日 MODIS/VIIRS 真彩云图；
- **Open-Meteo / CAMS**：天气、气温、风场、空气质量；
- **RainViewer**：雷达回波与短临预报；
- **KartaView / Mapillary**：众包街景；
- **AWS Terrain Tiles**：Terrarium DEM，用于 3D 地形；
- **天地图**：国内合规底图，需要 key，可由用户自行接入。

问题是它们**分辨率、时间粒度、投影、许可、可达性都不同**。卧游要做的，是把这些源收进一个本地界面：一个搜索框、一层层影像、一条时间轴、一张天气卡片。

### 1.2 现有方案为什么不够

| 方案              | 不足                                     |
| ----------------- | ---------------------------------------- |
| Google Earth      | 需要代理；不能离线；数据不可控           |
| QGIS              | 能力极强但偏“制图”，日常浏览门槛高       |
| 各类在线门户      | 单一数据源、单一时间点，缺少地点上下文   |
| 商业地图 API      | 按量计费、条款限制多，不适合个人长期探索 |
| 浏览器插件/聚合站 | 数据在别人服务器上，缓存与隐私不可控     |

### 1.3 与 v0.1 计划相比，现实发生了什么

| 原假设                | 当前现实                                          | 影响                                                      |
| --------------------- | ------------------------------------------------- | --------------------------------------------------------- |
| 前端用 Alpine + HTMX  | 原生 ES Module + 手写组件                         | 无 Node 构建；Node 只用于测试与 lint                      |
| 搜索用 Nominatim      | Open-Meteo Geocoding + BigDataCloud + Photon 兜底 | 中文结果更好，且当前网络可达                              |
| 街景以 Mapillary 为主 | KartaView 默认；Mapillary 作为可选 token 后端     | 默认无需 key，覆盖仍稀疏                                  |
| CARTO 可长期免 key    | 2026 年起所有栅格瓦片要求 API Key                 | 默认移除 CARTO，改用 Esri 浅色底图 + OpenFreeMap 矢量标注 |
| 离线靠“访问过的瓦片”  | 浏览器缓存 + 服务端 MBTiles + 导出 zip + PWA 壳   | 还没有“应用内导入离线包”                                  |
| 只用 pytest           | pytest + jsdom + Playwright + CI 矩阵             | 工程质量成为一等公民                                      |

### 1.4 当前快照

| 项       | 值                                                                       |
| -------- | ------------------------------------------------------------------------ |
| 版本     | 0.10.2                                                                   |
| 数据源   | 18 个注册源（含 8 个年度影像、1 个 DEM、1 个 GIBS 海拔、1 个内部无标识） |
| 奇观     | 151 条清单、150 个坐标、8 组标记                                         |
| 河流     | 462 条河流线、292 个流域面                                               |
| 火山     | 93 座主要火山、活跃/休眠状态、点击详情                                   |
| 湖泊     | 54 个主要湖泊、面积/深度/海拔、点击详情                                    |
| 山峰     | 76 座山峰 + 35 条山脉、海拔与所属山脉、点击详情                            |
| 盆地     | 28 个主要盆地、面积/海拔/主要河流、点击范围                                |
| 沙漠     | 34 个主要沙漠、面积/年降水/类型、点击范围                                  |
| 雨林     | 13 个主要雨林、面积/气候/类型、点击范围                                    |
| 草原     | 18 个主要草原、面积/气候/类型、点击范围                                    |
| 冻土     | 8 个主要冻土区、面积/年均地温/类型、点击范围                               |
| 后端     | FastAPI + httpx + SQLite/MBTiles                                         |
| 前端     | Jinja2 + 原生 ES Module + MapLibre GL JS 4.7.1                           |
| 测试     | 75 pytest + jsdom 交互 + 3 项 Playwright 回归                            |
| 打包     | `woyou` wheel，动态版本，PEP 639 license                                 |
| 默认 key | 无（Mapillary 可选 token；天地图由用户自行配置）                         |
| 运行边界 | 只监听 127.0.0.1，单用户，个人使用                                       |

---

## 2. 定位、目标与非目标

### 2.1 一句话定位

**一个本地运行、无需代理、面向个人的地理探索台：把全球开放影像、地形、街景、天气与地点信息收进一个浏览器界面。**

### 2.2 目标（Goals）

| 编号 | 目标                                     | 现状                                              |
| ---- | ---------------------------------------- | ------------------------------------------------- |
| G1   | 一条命令启动，5 分钟内看到第一张影像     | ✅ 已做到                                         |
| G2   | 多源影像/底图可切换、可叠加、可对比      | ✅ 已做到                                         |
| G3   | 地点上下文：天气、街景、收藏、坐标、外链 | ✅ 地点信息栏 + 城市百科                          |
| G4   | 时间维度：年度影像对比                   | ✅ 2017–2024 时间轴                               |
| G5   | 离线回看：缓存、导出、PWA                | 🟡 缓存/导出/PWA 壳已有；应用内离线包待补         |
| G6   | 易扩展：新增数据源尽量只改 YAML          | ✅ TMS/WMTS/PMTiles/矢量；entry-point 插件待 v1.0 |
| G7   | 可维护：测试、CI、打包、文档             | ✅ v0.9.0 持续维护                                |

### 2.3 非目标（Non-goals）

- ❌ 不做公开在线地图服务，不部署公网，不做账号/多用户/计费。
- ❌ 不做导航、测绘、工程测量或专业 GIS 分析；测量仅作观察参考。
- ❌ 不追求 1:1 复刻 Google Earth 的全球 3D 建筑与街景。
- ❌ 不做移动端原生 App；PWA 只作为桌面安装与离线壳。
- ❌ 不抓取 Google 瓦片，不绕过任何服务条款，不内置需要盗用 key 的源。
- ❌ 不默认批量下载整城/整国瓦片；导出受许可与数量双重限制。
- ❌ 不承诺“全球离线”；离线范围由用户显式选择。

### 2.4 成功指标

性能指标以本机（国内网络、无代理）实测为基线，随网络波动：

| 指标                   | 当前基线                             | 下一阶段目标                    |
| ---------------------- | ------------------------------------ | ------------------------------- |
| 本地热瓦片             | 2–5 ms                               | 保持 ≤50 ms                     |
| 重复打开同一区域       | 1–2 s                                | ≤1.5 s                          |
| 冷启动首屏底图可交互   | 3–6 s（视源而定）                    | 良好网络 ≤5 s；先出底图再出标注 |
| 启动健康检查对首屏影响 | 已延后到瓦片稳定后                   | 不抢占首批连接                  |
| 新增一个栅格源         | ≤10 行 YAML                          | 保持，并提供 schema 校验        |
| 后端测试               | 75 个                                | ≥75 个；核心模块覆盖 ≥70%       |
| CI                     | Python/Node 矩阵 + 打包 + Playwright | 保持全绿，新增性能回归          |
| 默认源 key 数          | 0                                    | 保持 0                          |

---

## 3. 约束与原则

### 3.1 产品约束

- **本地优先**：默认只绑 `127.0.0.1`；数据、缓存、收藏都在本机。
- **无代理可用**：默认源必须当前网络可直连；不可达时给可读错误与替代源。
- **无需 key**：默认能力不依赖商业 key；可选的 Mapillary/天地图由用户显式配置。
- **单用户**：不为多租户、权限、并发写优化。
- **可解释**：每个源的 attribution、缓存策略、导出许可在 UI/文档中可见。

### 3.2 工程约束

- Python ≥3.11；运行时依赖保持少而稳。
- 前端不引入构建链；Node 只用于测试、lint、Playwright。
- 数据源配置向后兼容：新增字段给默认值，旧 `sources.yaml` 不失效。
- 不把密钥、个人路径、缓存文件提交进仓库。
- 单人维护：优先小依赖、少抽象、可读代码。

### 3.3 合规边界

- 只接入许可清晰、允许直接访问的源；保留完整署名。
- Esri/OSM 默认只做本机显示缓存，**默认禁止离线批量导出**；`exportable: false` 可在 `sources.yaml` 覆盖，但责任由使用者承担。
- 不提供公网部署；如未来公开部署，需要重新评估《地图管理条例》、测绘资质与地图审核。
- 中国区域如使用天地图，自行申请 key 并遵守其条款；WGS-84 与 GCJ-02 不混用。

---

## 4. 当前架构

### 4.1 总览

```text
┌──────────────────────────────────────────────────────────────┐
│ 浏览器 http://127.0.0.1:8765                                  │
│ Jinja2 页面 + 原生 ES Module + MapLibre GL JS                 │
│  ├─ 顶栏：搜索 / 单位 / 分享 / 主题 / 设置                     │
│  ├─ 左栏：底图 / 标识 / 天气 / 地形 / 测量 / 离线 / 收藏        │
│  ├─ 面板：图层、收藏足迹、健康、导出、测量、街景                │
│  └─ PWA：manifest + Service Worker（应用壳）                   │
└───────────────────────────┬──────────────────────────────────┘
                            │ 同源 HTTP，无 CORS
┌───────────────────────────▼──────────────────────────────────┐
│ FastAPI（Python 3.11+）                                       │
│  ├─ /tiles/{source}/{z}/{x}/{y}   XYZ/TMS/WMTS/PMTiles/矢量    │
│  ├─ /api/v1/*                    天气/网格/搜索/街景/收藏/导出  │
│  ├─ /manifest.webmanifest /sw.js PWA                          │
│  └─ SQLite + MBTiles                                            │
│       设置 / 搜索缓存 / 健康 / 收藏 / 足迹                      │
│       瓦片缓存 / 离线导出包                                     │
└───────────────────────────┬──────────────────────────────────┘
                            │ httpx（连接池、超时、重试）
        OSM / Esri / EOX / NASA GIBS / AWS DEM / OpenFreeMap /
        Open-Meteo / RainViewer / KartaView / Mapillary
```

### 4.2 关键决策

| 决策点   | 选择                                        | 理由                             | 放弃的方案                       |
| -------- | ------------------------------------------- | -------------------------------- | -------------------------------- |
| 后端     | Python + FastAPI                            | 熟悉、异步、生态好               | Flask（同步）、Django（过重）    |
| 形态     | 本地 Web + 浏览器                           | 跨平台、零安装、迭代快           | Electron/Tauri（构建复杂）       |
| 前端     | Jinja2 + 原生 ES Module                     | 无构建链；测试用 Node 即可       | React/Vue（当前不需要）          |
| 地图     | MapLibre GL JS                              | 栅格/矢量/地形/交互一体，BSD     | Leaflet（无 3D）、Cesium（过重） |
| 存储     | SQLite + MBTiles                            | 单文件、零运维、可迁移           | PostGIS（个人工具不需要）        |
| 瓦片访问 | 按 source id 代理                           | 统一缓存、藏 key、避免 CORS/SSRF | 浏览器直连（不可控）             |
| 数据源   | YAML + 协议字段                             | 新增源不改代码；社区可贡献       | 硬编码                           |
| 标注     | OpenFreeMap 矢量                            | 无 key、中文 `name:zh`、全缩放   | CARTO（2026 起要 key）           |
| 默认源   | 直连、许可清晰                              | 满足无代理/可开源                | Google（条款/网络不允许）        |
| 测试     | pytest + MockTransport + jsdom + Playwright | 无外网、快、覆盖 UI 与真浏览器   | 只靠手工                         |
| 版本     | `woyou.__version__` 单一来源                | 避免文档/包元数据漂移            | 手写多处                         |

### 4.3 模块与职责

| 模块          | 职责                                | 关键文件                          |
| ------------- | ----------------------------------- | --------------------------------- |
| CLI           | 启动、端口、浏览器、数据目录        | `woyou/__main__.py`               |
| 应用          | 生命周期、路由、PWA、异常           | `woyou/app.py`                    |
| 配置          | 环境变量、数据目录、导出上限        | `woyou/config.py`                 |
| 源注册表      | YAML 合并、协议/Schema、URL 拼装    | `woyou/sources.py`                |
| 瓦片代理      | 参数校验、上游请求、缓存、PMTiles   | `woyou/tiles/proxy.py`            |
| 缓存          | MBTiles、全局预算、VACUUM、过期清理 | `woyou/tiles/cache.py`            |
| 瓦片指标      | 命中率、热缓存/上游延迟、预取计数    | `woyou/tiles/metrics.py`          |
| 视口预取      | 候选规划、限流、任务取消            | `woyou/api/prefetch.py`           |
| PMTiles       | v3 读取、单文件离线库               | `woyou/tiles/pmtiles.py`          |
| Providers     | 天气、网格、地理编码、雷达、街景    | `woyou/providers/*.py`            |
| 收藏/足迹     | CRUD、GeoJSON、去重                 | `woyou/api/bookmarks.py`          |
| 缓存/导出 API | 统计/清理/预算、导出任务            | `woyou/api/cache.py`、`export.py` |
| 数据层        | SQLite 连接、迁移、DAO              | `woyou/db.py`                     |
| 前端          | 地图、图层、面板、测量、PWA         | `woyou/static/js/*.js`            |

### 4.4 瓦片请求生命周期

1. 浏览器请求 `/tiles/{source}/{z}/{x}/{y}`。
2. 校验 source、zoom、x/y；超过源 max zoom 返回 204。
3. PMTiles 源：本地读取，不写网络缓存。
4. 其他源：查 MBTiles；命中直接返回，带 `Cache-Control`、`X-Woyou-Cache: hit` 与 `Server-Timing`。
5. 未命中：按 `(source, z, x, y)` 合并并发请求（单飞），只由第一个请求打上游。
6. 按 protocol 拼 URL（XYZ/TMS/WMTS/子域），`httpx` 请求上游；校验状态、Content-Type、大小；写入 MBTiles。
7. 失败返回 502 并记录健康；前端在连续失败后触发复检与降级。
8. 缓存按 `accessed_at` 裁剪；单源每 200 次写入触发一次全局预算检查（最多 30 秒一次），超限时 VACUUM 回收磁盘。
9. 地图停稳 700 ms 后，前端请求 `/api/v1/prefetch`；后端按视野外扩 20% 生成候选，跳过已缓存瓦片，以并发 4 预热，单次最多 96 张、最高 z16。

单飞与预取共享同一个上游抓取函数，所以预取不会和地图请求重复打上游；新视野会取消旧预取任务，缓存超预算时直接停止。

### 4.5 数据源插件

`Source` 当前支持：

| 字段                       | 说明                                                       |
| -------------------------- | ---------------------------------------------------------- |
| `id` / `name` / `category` | 唯一标识、显示名、`base/weather/terrain/overlay/reference` |
| `type`                     | `raster` / `raster-dem` / `vector` / `pmtiles`             |
| `protocol`                 | `xyz` / `tms` / `wmts`                                     |
| `url`                      | XYZ 模板；WMTS 为 KVP 基地址；支持 `{s}`                   |
| `subdomains`               | `{s}` 子域列表                                             |
| `wmts`                     | `layer/style/tilematrixset/format/params`                  |
| `path`                     | PMTiles 本地路径（相对 `data/` 或绝对）                    |
| `layers`                   | 矢量瓦片/PMTiles 的 MapLibre style 片段                    |
| `encoding`                 | DEM 编码（当前 `terrarium`）                               |
| `cache`                    | 是否允许落盘                                               |
| `exportable`               | 是否允许离线批量导出                                       |
| `group`                    | `annual` 表示年度时间轴图层                                |

示例：

```yaml
# TMS
- id: my-tms
  name: 我的 TMS
  url: "https://example.com/{z}/{x}/{y}.png"
  protocol: tms
  category: base

# WMTS（天地图示例；key 由用户提供）
- id: tianditu-img
  name: 天地图影像
  url: "https://t{s}.tianditu.gov.cn/img_w/wmts"
  protocol: wmts
  subdomains: ["0", "1", "2", "3"]
  wmts:
    layer: img
    tilematrixset: w
    format: tiles
    params:
      tk: "YOUR_KEY"
  category: base
  exportable: false

# 本地 PMTiles（栅格）
- id: offline-raster
  name: 本地离线影像
  type: pmtiles
  path: offline/city.pmtiles
  category: base
  max_zoom: 14

# 本地 PMTiles（矢量，需 layers）
- id: offline-vector
  name: 本地矢量
  type: pmtiles
  path: offline/vector.pmtiles
  category: overlay
  format: pbf
  max_zoom: 14
  layers:
    - id: buildings
      type: fill
      source-layer: building
      paint:
        fill-color: "#8a94a6"
        fill-opacity: 0.5
```

约定：`id` 稳定；不写密钥进仓库；数据源条款与 `cache/exportable` 一致；PMTiles 当前只支持 v3。

### 4.6 缓存与离线

- 默认总预算 5120 MB，可在设置中调整；单源上限为总预算的 1/4，运行期每 200 次写入检查一次全局占用。
- 裁剪按 `accessed_at` 从旧到新；裁剪后执行 `VACUUM` + WAL checkpoint，避免“逻辑变小、磁盘不缩”。
- 访问时间每小时最多写一次，降低 WAL 膨胀。
- 按日期命名的缓存（如每日云图）启动时清理 3 天前文件。
- 浏览器端对瓦片缓存 1 天；地图内部瓦片缓存 200 张。
- 离线导出：当前视野 + z 范围 → 每个源一个 MBTiles → zip（含 README/署名）；默认上限 4000 张；受 `exportable` 限制。
- PWA：Service Worker 只缓存应用壳与静态数据，不缓存 `/api` 与 `/tiles`；离线时仍可打开界面。

### 4.7 API

| 方法             | 路径                                        | 说明                        |
| ---------------- | ------------------------------------------- | --------------------------- |
| GET              | `/`                                         | 主页面                      |
| GET              | `/healthz`                                  | 存活 + 版本                 |
| GET              | `/manifest.webmanifest`                     | PWA 清单                    |
| GET              | `/sw.js`                                    | Service Worker              |
| GET              | `/tiles/{source}/{z}/{x}/{y}`               | 瓦片代理/缓存/PMTiles       |
| GET              | `/api/v1/config`                            | 应用配置、源、缓存/导出上限 |
| GET              | `/api/v1/sources`                           | 全部源                      |
| GET              | `/api/v1/weather`                           | 当前/24h/7d                 |
| GET              | `/api/v1/radar`                             | RainViewer 帧               |
| GET              | `/api/v1/grid`                              | 气温/风场/空气质量网格      |
| GET              | `/api/v1/streetview`                        | KartaView/Mapillary         |
| GET              | `/api/v1/streetview/image/{id}`             | 图片代理                    |
| GET              | `/api/v1/search`                            | 地名搜索                    |
| GET              | `/api/v1/reverse`                           | 逆地理编码                  |
| GET/POST         | `/api/v1/bookmarks`                         | 收藏列表 / 新增             |
| GET/PATCH/DELETE | `/api/v1/bookmarks/{id}`                    | 收藏详情 / 更新 / 删除      |
| POST             | `/api/v1/bookmarks/bulk-delete`             | 批量删除收藏                |
| GET/POST         | `/api/v1/bookmarks/export`、`/import`       | GeoJSON（导入自动去重）     |
| GET/POST/DELETE  | `/api/v1/visits`                            | 足迹                        |
| GET              | `/api/v1/cache`                             | 缓存统计                    |
| PUT              | `/api/v1/cache/budget`                      | 总预算                      |
| DELETE           | `/api/v1/cache/{key}`、`/cache`             | 单源/全部清理               |
| POST             | `/api/v1/cache/open`                        | 打开数据目录                |
| POST             | `/api/v1/export/estimate`                   | 导出估算                    |
| POST/GET/DELETE  | `/api/v1/export`、`/{id}`、`/{id}/download` | 导出任务/下载               |
| GET              | `/api/v1/health`                            | 健康检查（`?refresh=1`）    |
| GET              | `/api/v1/stats`                             | 缓存/数据库/瓦片指标        |
| POST/GET         | `/api/v1/prefetch`                          | 触发 / 查看视口预取任务     |

错误统一 JSON；瓦片错误按状态码返回；所有写接口只接受本机同源请求。

### 4.8 数据模型

SQLite schema v2：

```sql
settings(key PRIMARY KEY, value)
search_cache(query PRIMARY KEY, result, created_at)
source_health(source_id PRIMARY KEY, ok, latency_ms, checked_at, error)
bookmarks(id, lat, lon, zoom, title, note, created_at)
visits(id, lat, lon, zoom, visited_at)
```

- 时间统一 UTC ISO8601；经纬度 WGS-84。
- `PRAGMA user_version` 迁移；启动时建索引。
- 搜索缓存 30 天清理；足迹最多保留 2000 条，5 分钟内同位置去重。
- 收藏/足迹导入导出使用 GeoJSON。

### 4.9 前端

```text
static/js/
  app.js        # 初始化、状态、搜索/天气/雷达/分享/自然地理/设置
  map.js        # MapLibre、底图、标注、地形、自然地理点/面图层、矢量源
  overlays.js   # 气温热力图、风场粒子
  bookmarks.js  # 收藏/足迹、GeoJSON
  compare.js    # 卷帘对比
  imagery.js    # 年度时间轴
  health.js     # 健康面板/降级
  measure.js    # 距离/面积
static/
  sw.js / manifest.webmanifest / data/
```

- 无构建链；模块直接由浏览器加载。
- 状态以 `state` 对象 + localStorage 为主；URL 同步视角/图层。
- 首屏顺序：底图 → 标注（等瓦片空闲）→ 健康检查（再延后）。
- 可访问性：tooltip + `aria-pressed`；键盘 `/`、`R`、`Esc`、街景 `←/→`。

---

## 5. 已完成版本

| 版本   | 日期       | 主要内容                                                           | 状态 |
| ------ | ---------- | ------------------------------------------------------------------ | ---- |
| v0.1.0 | 2026-11-10 | 多源底图、瓦片缓存、搜索、天气、雷达/云图、MSN 风格界面            | ✅   |
| v0.1.1 | 2026-11-11 | 启动体验、Ctrl+C、GUI 浏览器、数据目录预检                         | ✅   |
| v0.2.0 | 2026-11-11 | 气温热力图、风场、空气质量、网格 API                               | ✅   |
| v0.3.0 | 2026-11-11 | KartaView 街景、失效图片过滤、深链                                 | ✅   |
| v0.3.1 | 2026-11-11 | 街景图片本地代理与回退                                             | ✅   |
| v0.4.0 | 2026-11-12 | 多源街道底图、合成模式、透明度                                     | ✅   |
| v0.5.0 | 2026-11-28 | 收藏/足迹、分享、年度时间轴、卷帘对比、缓存/健康                   | ✅   |
| v0.5.1 | 2026-11-28 | 移除 CARTO key 依赖；Esri 浅色底图 + OpenFreeMap 矢量标注          | ✅   |
| v0.6.0 | 2026-11-28 | 3D 地形、离线导出、PWA、TMS/WMTS/PMTiles、测量、街景全景/Mapillary | ✅   |
| v0.6.1 | 2026-11-29 | 首屏加载优化：标注/健康检查延后、去图层重建、缓存与预连接          | ✅   |
| v0.6.2 | 2026-11-29 | 40 项测试、CI/ESLint/Prettier/Playwright、动态版本、打包、合规导出 | ✅   |
| v0.6.3 | 2026-11-29 | 顶栏随机传送按钮与范围下拉                                         | ✅   |
| v0.6.4 | 2026-11-29 | 修复初始化前点击与数据超时；静态资源版本化                         | ✅   |
| v0.7.0 | 2026-11-29 | 右侧地点信息栏、天气与城市百科                                     | ✅   |
| v0.7.1 | 2026-11-29 | 城市百科切换到求闻/百度，首次 <1 秒                                | ✅   |
| v0.7.2 | 2026-11-29 | 修复城市图片懒加载死锁，新增本地图片代理                           | ✅   |
| v0.8.0 | 2026-11-29 | 世界奇观图层、双色标记与详情卡                                     | ✅   |
| v0.9.0 | 2026-11-29 | 奇观扩充至 130 条、8 组标记、乌鲁鲁图片纠错                        | ✅   |
| v0.9.1 | 2026-11-29 | NASA GIBS 海拔高度图层                                             | ✅   |
| v0.9.2 | 2026-11-29 | 再增 21 条奇观，151 条 / 150 坐标                                  | ✅   |
| v0.9.3 | 2026-11-29 | 河流线、流域面与详情卡                                             | ✅   |
| v0.9.4 | 2026-11-29 | 河流点击命中区优化                                                 | ✅   |
| v0.9.5 | 2026-11-29 | 全球 292 个 HydroBASINS 流域面，懒加载                             | ✅   |
| v0.9.6 | 2026-11-29 | 选中河流高亮其流域范围                                             | ✅   |
| v0.10.0 | 2026-12-05 | Host/Origin 防护；导出取消；单飞/预取；自然地理四图层           | ✅   |
| v0.10.1 | 2026-12-06 | 盆地与沙漠范围图层；自然地理六图层；版本与文档同步               | ✅   |
| v0.10.2 | 2026-12-06 | 雨林/草原/冻土范围图层；自然地理九图层；通用面图层重构           | ✅   |

---

## 6. 路线图

### 6.1 v0.10.x：安全收口与导出稳定性（当前阶段）

目标：在继续加功能之前，把“本机服务”的边界守住，并补齐导出与缓存的稳定性。

| #   | 任务                | 产出                                                        | 验收                                             |
| --- | ------------------- | ----------------------------------------------------------- | ------------------------------------------------ |
| 1   | 安全边界 ✅         | Host/Origin/`Sec-Fetch-Site` 校验、安全头、`--allow-lan`    | 伪造 Host 返回 400；跨站写请求返回 403           |
| 2   | 导出稳定性 ✅       | 取消任务、运行中删除 409、启动清理孤儿文件、关闭 SQLite     | 取消后无半成品；重启不残留旧目录                 |
| 3   | 视口预取 + 单飞 ✅  | `prefetch.py` + `PrefetchScheduler`；同瓦片并发合并         | 并发请求只打一次上游；有开关/限流；有回归测试     |
| 4   | 收藏增强 ✅         | 搜索/排序/批量删除/重复导入提示；`bulk-delete` API          | 100 条收藏下操作流畅；jsdom 覆盖                  |
| 5   | 视觉基线            | CI 固定 CJK 字体，Playwright `toHaveScreenshot`             | 桌面 1440×900 基线稳定，差异阈值可解释           |
| 6   | 性能预算 + 发布元数据 ✅ | 瓦片指标、首屏耗时、资产预算测试；补 `project.urls`      | 超预算测试失败；wheel 元数据完整                  |

**v0.10.x 验收**：75 测试全绿；非回环监听必须显式确认；安全头、导出取消、单飞/预取、自然地理九图层与性能预算都有回归测试。

### 6.2 v0.11：离线与插件（约 3–4 周）

目标：把“本地优先”从缓存升级为真正的离线工作流。

| #   | 任务              | 产出                                             | 验收                                       |
| --- | ----------------- | ------------------------------------------------ | ------------------------------------------ |
| 1   | 本地 PMTiles 导入 | 扫描 `data/offline/` + 上传（限大小）+ 源管理 UI | 选中文件即可作为底图/矢量层，无需手改 YAML |
| 2   | 本地 MBTiles 源   | `type: mbtiles` / 或复用 PMTiles 适配层          | 导出的 MBTiles 可在应用内直接打开          |
| 3   | 导出管理          | 任务历史、TTL、磁盘占用、失败重试                | 关闭面板后任务可恢复；旧包自动清理         |
| 4   | 数据源 schema v1  | 字段校验、错误提示、示例、迁移说明               | 旧 YAML 不失效；错误可读                   |
| 5   | 主题与 i18n 基础  | 明暗主题变量、文案抽取                           | 中英文可切换；不破坏现有布局               |
| 6   | 覆盖率门禁        | coverage.py + 阈值                               | 核心模块 ≥70%，CI 阻止回退                 |

**v0.11 验收**：断网后可用本地 PMTiles 浏览；导出包能在应用内重开；新增源配置错误有明确提示。

### 6.3 v1.0：可插件化与可分发（远期）

- Provider/数据源 entry-point 插件，第三方可独立发源包；
- `sources.yaml` schema v1 冻结，保证向后兼容；
- 文档站（架构、源开发、排障、许可矩阵）；
- 可选 PyInstaller 单文件分发（Windows 优先）；
- 可选 i18n 完整化、更多主题、更多底图预设。

### 6.4 暂不承诺（Backlog）

以下方向有价值，但不进入当前版本承诺，避免范围蔓延：

- Kiwix/离线百科、STAC 时序检索、3D 建筑、globe 视角；
- 多用户/公网部署、账号体系；
- 移动端原生 App；
- 自动抓取/批量镜像整城瓦片；
- 全自动数据源发现。

---

## 7. 工程规范

### 7.1 分支、提交与版本

- trunk-based：`master` + 短生命周期 `feat/*`、`fix/*`。
- Conventional Commits：`feat/fix/docs/refactor/test/chore/perf`。
- 版本唯一来源：`woyou/__init__.py`；`pyproject.toml` 动态读取；`index.html` 用 Jinja 渲染。
- 用户可见变更写入 `CHANGELOG.md`；开发细节写入 `document.md`。
- 发布：更新版本 → CHANGELOG → 测试 → 打 tag → 构建 wheel → GitHub Release。

### 7.2 测试

| 层       | 工具                           | 覆盖                                                          |
| -------- | ------------------------------ | ------------------------------------------------------------- |
| 单元     | pytest + `httpx.MockTransport` | provider 解析、缓存裁剪、sources 合并、代理错误码、打包一致性 |
| 接口     | FastAPI TestClient             | 收藏/足迹、导出、PWA、配置、健康                              |
| 前端     | jsdom + vm                     | 图层联动、天气卡片、收藏、时间轴、对比、测量、地形、导出面板  |
| 真浏览器 | Playwright                     | 首页/图层面板/设置渲染，截图 artifact                         |
| 手工     | 浏览器                         | 3D、全景、真实瓦片、移动端布局                                |

目标：v0.9 起核心模块覆盖率 ≥70%；每个 bug 先补回归测试。前端 fixture 与真实源注册表由 Python 测试强一致校验。

### 7.3 CI

GitHub Actions：

- Python 3.11 / 3.12 / 3.13：ruff + pytest；
- Node 20 / 22：`npm ci` + jsdom + ESLint + Prettier check；
- 打包：`python -m build` + `twine check`；
- 浏览器：Playwright + Chromium（`--with-deps`），固定 `ubuntu-24.04`（Playwright 1.50.1 不支持 26.04），截图 artifact；
- 依赖缓存：pip / npm。

本地等价命令：

```bash
python -m pip install -e ".[dev]"
npm ci
make lint
make test
npx playwright install chromium
WOYOU_PYTHON=proj_env/bin/python npm run test:e2e
```

### 7.4 打包

- `setuptools>=77`，PEP 639 `license` + `license-files`；
- 动态版本；classifiers、keywords、readme content-type；
- package-data 精确列出 templates/static/data/PWA 资源；
- `requirements.txt` 是运行时固定版本，`requirements-dev.txt` 是开发工具；
- 发布前 `python -m build` + `twine check dist/*`；
- 安装/升级不破坏 `data/` 与 `sources.yaml`。

### 7.5 文档

- README：用户视角的能力、快速开始、数据源、许可、性能与边界；
- CHANGELOG：按版本的用户可见变更；
- document.md：开发记录、验证数据、已知问题；
- plan.md：当前架构与未来路线（本文）；
- 任何新数据源/协议必须同时更新 README 与示例配置。

### 7.6 性能预算

| 项                   | 预算                                              | 守护方式                     |
| -------------------- | ------------------------------------------------- | ---------------------------- |
| 热瓦片代理           | ≤50 ms                                            | `/api/v1/stats` 的 `hot_p95_ms` |
| 首屏静态资源（本地） | ≤1.5 s                                            | 首屏壳字节预算 + 浏览器实测   |
| 首屏壳资源（未压缩） | ≤1280 KiB；单文件 JS ≤128 KiB；CSS ≤60 KiB         | `tests/test_performance.py`   |
| 懒加载数据           | `rivers.json` ≤6 MiB；火山/山峰/盆地/沙漠 ≤64 KiB；湖泊/雨林/草原/冻土 ≤32 KiB | `tests/test_performance.py`   |
| 冷瓦片上游           | 单张 ≤2 s（良好网络）                             | `upstream_p95_ms`            |
| 标注延迟             | 底图瓦片空闲后 ≤2.5 s 内出现                      | 延后加载逻辑                 |
| 健康检查             | 首屏瓦片稳定后才发起（最多等 8 s），单次探测 ≤5 s | 延后探测                     |
| 地图内存             | 连续平移 10 分钟无持续增长                        | 手工 + Playwright            |
| 导出                 | 4000 张以内；任务可取消/可清理                    | 单测 + 上限校验              |
| 视口预取             | 单次 ≤96 张、≤z16、并发 4、可关闭                 | 服务端限流 + 前端开关        |

### 7.7 安全与合规

- 只监听 `127.0.0.1`；`--host 0.0.0.0` 时明确警告。
- 瓦片只认 source id，拒绝任意 URL/路径穿越。
- 不记录 token；Mapillary token 只在服务端环境变量。
- 导出受 `exportable` + 4000 张上限双重限制。
- 署名完整；Esri/OSM 的缓存与再分发风险在 README 明示。
- 依赖升级先跑测试；不引入来源不明的瓦片源。

---

## 8. 风险与应对

| 风险                                | 概率 | 影响 | 应对                                                          |
| ----------------------------------- | ---- | ---- | ------------------------------------------------------------- |
| 上游延迟/限流（尤其 OSM）           | 高   | 高   | 缓存、预取、单飞、并发上限；默认 Esri 影像；本地 PMTiles      |
| 浏览器同域 6 连接                   | 高   | 中   | 视口预取（v0.10.x）、减少首屏请求、标注延迟                    |
| 矢量标注 PBF/中文字体较大           | 中   | 中   | 已延迟加载；v0.10.x 评估轻量 fallback/本地缓存                 |
| 第三方源条款/URL 变更（CARTO 先例） | 高   | 高   | 配置驱动、健康检查、无 key 默认、README 记录替代方案          |
| AWS DEM 在部分网络不可达            | 中   | 中   | 地形开关提示；`sources.yaml` 可替换 DEM                       |
| PMTiles 只有 v3                     | 低   | 中   | 文档明确；v0.10 做导入校验与错误提示                          |
| Esri/OSM 缓存/导出合规              | 中   | 高   | `exportable:false`、数量上限、README 风险说明                 |
| 缓存膨胀/磁盘占满                   | 中   | 中   | 全局预算、VACUUM、过期清理、设置页可见                        |
| 单人维护/范围蔓延                   | 高   | 中   | 非目标清单、版本节奏、backlog 不承诺                          |
| 测试/CI 环境差异（字体/WebGL）      | 中   | 低   | 固定字体、Playwright 只做冒烟/截图 artifact，像素基线单独门禁 |
| 坐标系混用                          | 中   | 高   | 内部 WGS-84；国内源单独标注；不混用 GCJ-02                    |

---

## 9. 验收清单（Definition of Done）

每个版本发布前：

- [ ] 功能按验收标准可用，已知问题写入 release note
- [ ] `ruff check .` 通过
- [ ] `pytest` 全绿（v0.10 起 ≥75，覆盖率 ≥70%）
- [ ] `npm test`、`npm run lint`、`npm run format:check` 通过
- [ ] Playwright 冒烟通过；视觉基线（若启用）通过
- [ ] `python -m build` + `twine check` 通过
- [ ] 版本号、README、CHANGELOG、package.json 一致（测试守护）
- [ ] 新数据源有 `attribution`、`cache`、`exportable` 与示例
- [ ] 无密钥、无个人路径、无缓存/大文件进入仓库
- [ ] 从零安装按 README 可复现
- [ ] 性能预算无明显回退

---

## 10. 待决问题

| #   | 问题                          | 备选                               | 倾向                                  |
| --- | ----------------------------- | ---------------------------------- | ------------------------------------- |
| 1   | 公开仓库地址 / `project.urls` | 暂缺 / 填入 GitHub                 | 确定后补 metadata                     |
| 2   | 像素截图基线                  | 只做冒烟 / 固定字体后门禁          | v0.10.x 固定 CJK 字体再启用            |
| 3   | 矢量标注回退                  | 保持 OpenFreeMap / Esri 参考层兜底 | 先监控，必要时加轻量 fallback         |
| 4   | 应用内离线包                  | 先 PMTiles / 先 MBTiles            | v0.10 先 PMTiles，再 MBTiles          |
| 5   | Esri 缓存默认                 | 保持 true + 警告 / 默认 false      | 保持 true，默认禁导出；文档明示       |
| 6   | 数据目录                      | 当前项目目录/`~/.local/share`      | v0.10 引入 platformdirs，兼容旧路径   |
| 7   | i18n                          | 中文优先 / 中英双语                | 中文优先；v0.10 抽文案，v1.0 完整     |
| 8   | Mapillary token               | 环境变量 / 设置页                  | 保持环境变量，避免密钥落 localStorage |

---

## 11. 附录

### 11.1 目录结构

```text
woyou/
  __main__.py            # CLI
  app.py                 # FastAPI 生命周期/路由/PWA
  config.py              # 设置
  sources.py             # 源模型、YAML、协议 URL
  db.py                  # SQLite
  tiles/
    cache.py             # MBTiles + 预算/清理
    proxy.py             # 瓦片代理
    pmtiles.py           # PMTiles v3 读取
  providers/
    weather.py radar.py grid.py geocode.py streetview.py
  api/
    bookmarks.py cache.py export.py
  static/
    css/style.css
    js/app.js map.js overlays.js bookmarks.js compare.js imagery.js health.js measure.js
    data/                # Natural Earth 陆地/城市
    sw.js manifest.webmanifest icon-*.png
    vendor/              # maplibre / pannellum
  templates/index.html
sources.yaml
tests/
  test_basic.py test_providers.py test_cache.py test_sources.py test_proxy.py test_packaging.py
  test_frontend.cjs
  fixtures/ e2e/
package.json package-lock.json
pyproject.toml requirements.txt requirements-dev.txt
.github/workflows/ci.yml
CHANGELOG.md README.md document.md plan.md
data/                    # 运行时生成，gitignore
```

### 11.2 参考

- MapLibre GL JS：https://maplibre.org/
- FastAPI：https://fastapi.tiangolo.com/
- MBTiles：https://github.com/mapbox/mbtiles-spec
- PMTiles：https://docs.protomaps.com/pmtiles/
- OpenFreeMap：https://openfreemap.org/
- EOX Sentinel-2 cloudless：https://s2maps.eu/
- NASA GIBS：https://earthdata.nasa.gov/gibs
- Open-Meteo：https://open-meteo.com/
- RainViewer：https://www.rainviewer.com/api.html
- KartaView：https://kartaview.org/
- Mapillary：https://www.mapillary.com/developer
- AWS Terrain Tiles：https://registry.opendata.aws/terrain-tiles/
- Natural Earth：https://www.naturalearthdata.com/
- 天地图：https://www.tianditu.gov.cn/
- OSM 瓦片政策：https://operations.osmfoundation.org/policies/tiles/
- 《地图管理条例》：https://www.gov.cn/gongbao/content/2016/content_2979707.htm

---

> 先把本地体验做扎实，再谈远方的地图。
