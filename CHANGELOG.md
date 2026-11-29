# 变更日志

本项目遵循 [Keep a Changelog](https://keepachangelog.com/zh-CN/1.1.0/) 的结构；版本号以 `woyou/__init__.py` 为唯一来源。

## [0.6.4] - 2026-11-29

### 修复
- 随机传送按钮在初始化完成前点击无响应：提前绑定并等待地图就绪。
- 陆地/城市数据请求增加超时与任意地点回退；失败会提示而不是静默卡住。
- `app.js` / `style.css` 增加版本查询，Service Worker 忽略 query，避免旧缓存导致按钮未绑定。

## [0.6.3] - 2026-11-29

### 新增
- 顶栏随机传送按钮：点击随机跳转，悬停提示 `R` 快捷键。
- 按钮旁的范围下拉：仅陆地 / 城市 / 任意；与设置面板双向同步。

## [0.6.2] - 2026-11-29

### 工程
- 后端测试从 19 项扩展到 40 项：provider 解析（weather/grid/geocode/radar/streetview）、缓存裁剪与过期清理、sources 合并优先级、瓦片代理错误码。
- 前端测试改用 `tests/fixtures/sources.mock.json`，不再正则解析 `sources.py`；新增 `package.json` / `package-lock.json`、ESLint、Prettier 与 `npm ci` 工作流。
- 新增 Playwright 真浏览器冒烟与截图产物（`tests/e2e`），CI 单独跑 Chromium。
- 新增 GitHub Actions：Python 3.11–3.13、Node 20/22、ruff、pytest、前端回归、wheel 构建与 `twine check`。
- `pyproject.toml` 改用动态版本（唯一来源 `woyou.__version__`）、PEP 639 `license`、classifiers、精确 package-data；新增 `requirements-dev.txt`、`Makefile`、pre-commit。
- 新增 `CHANGELOG.md` 与版本/依赖一致性测试；清理文档中的历史计数与版本漂移。
- 合规：新增 `exportable` 字段，Esri/OSM 默认禁止离线批量导出；README 明确缓存与再分发风险。

## [0.6.1] - 2026-11-29

### 修复
- 首屏加载优化：矢量标注等待底图瓦片空闲后显示；启动健康检查延后到瓦片稳定后执行。
- 初始 `setLabels` 不再对同一数据源重复 remove/add 图层；底图关闭 raster fade；地图瓦片缓存提高到 200；预连接 OpenFreeMap。

## [0.6.0] - 2026-11-28

### 新增
- 3D 地形与山体阴影（AWS Terrarium DEM、夸张系数、地形分享参数）。
- 离线区域导出：瓦片估算、后台任务、进度、MBTiles zip 下载。
- PWA：manifest、Service Worker、192/512 图标。
- `sources.yaml` 协议扩展：TMS、WMTS、`{s}` 子域、矢量瓦片与本地 PMTiles v3。
- 距离/面积测量、十进制/度分秒/度分坐标格式。
- 随机传送的陆地/城市/任意模式（Natural Earth 数据）。
- 街景 Pannellum 全景查看、键盘翻页、可选 Mapillary 后端。

## [0.5.1] - 2026-11-28

### 修复
- CARTO 要求栅格瓦片带 API Key，移除默认 CARTO 源；改用 Esri 浅色底图与 OpenFreeMap 矢量中文标注。

## [0.5.0] - 2026-11-28

### 新增
- 收藏与足迹、GeoJSON 导入导出、视角分享链接。
- 2017–2024 年度无云影像时间轴、卷帘对比。
- 缓存统计/单源清理/总预算、健康面板与自动降级。

## [0.4.0] - 2026-11-12

### 新增
- Carto Voyager/Light、OSM HOT、透明标注；多源底图合成与叠加透明度。

## [0.3.1] - 2026-11-11

### 修复
- 街景图片改走本地代理，失败自动切换下一张。

## [0.3.0] - 2026-11-11

### 新增
- KartaView 街景图层与照片查看器。

## [0.2.0] - 2026-11-11

### 新增
- 气温热力图、风场流线、空气质量图层与 `/api/v1/grid`。

## [0.1.1] - 2026-11-11

### 修复
- 启动日志、Ctrl+C、GUI 浏览器打开与数据目录预检。

## [0.1.0] - 2026-11-10

### 新增
- 首个可运行版本：多源底图、瓦片缓存、中文搜索、天气、雷达/云图与基础界面。
