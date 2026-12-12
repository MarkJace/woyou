# 卧游 · Woyou

> 不出户，游天下。
>
> 一个本地运行、无需代理的个人地理探索台。

**v1.0.0** · Python 3.11+ · MIT · 单用户 / 只监听 `127.0.0.1`

---

## v1.0 正式版

**v1.0.0**（2026-12-12）是卧游的首个正式发行版。它把此前 0.x 阶段的多源底图、自然地理图层、天气/街景、收藏与离线能力收束为一套可日常使用的本地工具。

**v1.0 的范围**

- 单用户、只监听 `127.0.0.1` 的本地 Web 应用；
- 18 个注册数据源，覆盖卫星影像、街道地图、云图、DEM 与内部无标识底图；
- 3D 地形、山体阴影、海拔图层，以及九个自然地理点/面图层；
- 天气、雷达、环境图层、街景、城市百科；
- 收藏/足迹、分享链接、时间轴、卷帘对比、测量、随机传送、MBTiles 导出与 PWA；
- 可选高德 JS API 2.0 独立 3D 视图，Key/安全密钥只保存在本机浏览器；
- 75 个 pytest、jsdom 交互回归与 Playwright 冒烟。

**v1.0 不包含**

- 应用内导入离线 PMTiles/MBTiles、插件 entry-point、PyInstaller 单文件分发；
- 多用户、公网部署、账号体系；
- 完整的 i18n 与主题市场。

这些方向保留在 1.x 路线图中，不作为 1.0 的发布条件。版本号遵循 SemVer；日常称呼可用“v1.0”，精确版本为 `1.0.0`。

---

## 这是什么

**卧游**把全球的卫星影像、街道地图、地形、天气、雷达、街景和地点信息，收进一个在浏览器里打开的个人界面。

它不是一个地图服务：

- 不面向公众提供访问，不部署公网；
- 不需要账号，不上传你的收藏或足迹；
- 一条命令启动，浏览器打开 `127.0.0.1`；
- 默认数据源尽量选择**当前网络可直连、无需 key** 的服务。

v1.0 已包含：

- 在 18 个注册源之间切换：6 个常规底图、8 个 Sentinel-2 年度影像、GIBS 云图、AWS DEM、GIBS 海拔、1 个内部无标识底图；
- 用 OpenFreeMap 矢量瓦片显示中文地名，标注延迟到底图之后再加载；
- 打开 3D 地形与山体阴影，调整夸张系数；
- 打开独立的海拔高度图层，用彩色高程查看全球海拔分布；
- 打开“自然地理特征”图层，分别查看 462 条主要河流线、292 个流域面、93 座世界主要火山、54 个主要湖泊、111 座山峰/山脉、28 个主要盆地、34 个主要沙漠、13 个主要雨林、18 个主要草原和 8 个主要冻土区；
- 可选接入高德地图 JS API 2.0，在独立视图中查看真正的 3D 地图、楼块与卫星影像；
- 查看天气、24 小时与 7 天预报，叠加雷达/云图、气温热力图、风场与空气质量；
- 查看 KartaView 街景，Mapillary 作为可选后端，全景照片可自由环视；
- 收藏视角、记录足迹、导入导出 GeoJSON、复制当前视角链接；
- 在 2017–2024 年度无云影像之间拖动时间轴，左右卷帘对比两套底图；
- 测量距离/面积，切换十进制、度分秒、度分坐标格式；
- 用按钮或 `R` 键随机传送，可选仅陆地、城市或任意位置；
- 把当前视野导出为 MBTiles zip，把应用安装为 PWA；
- 用 `sources.yaml` 接入 TMS、WMTS、`{s}` 子域、矢量瓦片和本地 PMTiles；
- 查看/清理本地缓存，设置总预算，检查数据源健康并自动降级；
- 地图停稳后在后台预取视野附近瓦片，同一瓦片的并发请求只打一次上游；
- 收藏支持搜索、排序、批量删除；重复导入会跳过并提示。

---

## 名字的由来

「卧游」出自《宋书·宗炳传》。南朝画家宗炳年老多病，感叹名山难以遍游，于是把游历过的山水画满四壁，说：

> 老疾俱至，名山恐难遍睹，唯当澄怀观道，卧以游之。

躺着看画，神游万里。后来「卧游」成了中国山水画里的一个母题——不出门，也能游遍天下。

英文名 **Woyou**，_Armchair atlas — explore the world from your desk._

---

## 能做什么

### 地图与影像

- **OpenStreetMap** 街道图（`tile.openstreetmap.de`）
- **Esri World Street / Light Gray** 街道图
- **OSM HOT** 人道主义风格街道图
- **Esri World Imagery** 卫星影像（默认底图）
- **Esri World Topo** 地形图
- **EOX Sentinel-2 年度无云影像 2017–2024**
- **NASA GIBS MODIS** 每日真彩云图

**多源合成**：勾选“多源合成”后，底图从单选变为多选，第一张为主底图，其余按“叠加透明度”混合。

**卷帘对比**：左侧当前底图与右侧另选底图并排显示，拖动中间分隔线比较。

### 地图标识

左上角的“地图标识”按钮控制城市与道路标注，状态保存在本机浏览器。

标注使用 **OpenFreeMap 矢量瓦片**（OpenMapTiles schema），优先读取 `name:zh`，因此中文地名不需要额外字体或 key。卫星影像、年度影像和浅色街道图上会自动叠加；OSM / Esri Street / OSM HOT / Esri 地形图本身带文字，不再重复叠加。

关闭标识时：

- OSM、Esri Street、OSM HOT 切换到无标注的 Esri 浅色底图；
- Esri 地形图切换到 Terrain Base；
- 影像、年度影像只隐藏标注层。

标注会等底图瓦片基本加载完再出现，避免大体积 PBF 和中文字体分片抢占首屏连接。

### 自然地理特征：河流、火山、湖泊、山峰、盆地、沙漠、雨林、草原与冻土

左侧工具栏“自然地理特征”按钮打开一个面板，可分别开启河流、火山、湖泊、山峰/山脉、盆地、沙漠、雨林、草原、冻土；图层面板里的“自然地理特征”区提供同样九个开关，状态双向同步。后续新增的自然要素也会收进这里。

**河流**

- 462 条 Natural Earth 50m 河流线，按名称标注；292 个 HydroBASINS 3 级流域面以半透明蓝色叠加，覆盖全部陆地主要河流；
- 低缩放看流域范围，放大后看河道形状与河流名称；
- 点击河流线，右侧显示长度、流域面积、河口、流经国家与简介；所选河流对应的流域面会加深高亮；图片按河流名从求闻/百度加载，经本地代理；
- 分享链接支持 `?rivers=1`；署名自动加入 `Natural Earth rivers · HydroBASINS`。

**火山**

- 内置 93 座世界主要火山，覆盖环太平洋、地中海、东非裂谷、冰岛、安第斯、加勒比与南极等区域；
- 按状态着色：活跃（1900 年以来有喷发）为红色，休眠为橙色；低缩放自动聚合，放大后显示单点；
- 点击火山标记，右侧显示类型、海拔、最近喷发、状态、国家/地区、坐标与一段简介；图片按火山名从求闻/百度加载，经本地图片代理；
- 分享链接支持 `?volcanoes=1`；数据为编辑整理，参考 Smithsonian Global Volcanism Program、USGS 与公开百科，坐标、海拔和喷发时间为近似值，仅作地理观察。

**湖泊**

- 内置 54 个全球主要湖泊，涵盖里海、苏必利尔湖、贝加尔湖、坦噶尼喀湖、的的喀喀湖、青海湖、死海等；
- 按湖泊类型区分淡水湖、咸水湖、冰川湖、火山口湖、水库与冰下湖，统一使用蓝色标记；低缩放聚合；
- 点击标记，右侧显示类型、面积、最大深度、海拔、国家/地区、坐标与简介；图片按湖名从求闻/百度加载；
- 分享链接支持 `?lakes=1`；面积、深度与海拔为近似值，湖泊面积会随季节变化。

**山峰与山脉**

- 内置 111 条山峰/山脉数据：76 座代表性山峰（含 14 座 8000 米级）与 35 条主要山脉/高原；
- 山峰用蓝灰色、山脉用赭色标记，低缩放自动聚合；山脉以最高点作为高度参考；
- 点击标记，右侧显示类型、海拔（或最高点/最高海拔）、所属山脉、国家/地区、坐标与简介；
- 分享链接支持 `?mountains=1`；坐标为代表性位置，海拔为近似值。

**盆地**

- 内置 28 个世界主要盆地：亚马孙、刚果、尼罗河、密西西比、长江、塔里木、柴达木、四川、大自流、巴黎盆地等；
- 盆地以半透明青绿色范围面显示，带边界和名称标注；覆盖河流盆地、构造盆地与沉积盆地；
- 点击范围面，右侧显示类型、面积、平均海拔、主要河流、国家/地区、坐标与简介；
- 分享链接支持 `?basins=1`；边界为简化示意范围，面积与海拔为近似值。

**沙漠**

- 内置 34 个世界主要沙漠：撒哈拉、阿拉伯、戈壁、塔克拉玛干、卡拉哈里、纳米布、阿塔卡马、大维多利亚、莫哈韦、塔尔等；
- 沙漠以半透明沙色范围面显示，带边界和名称标注；区分热沙漠、冷沙漠、海岸沙漠与盐漠；
- 点击范围面，右侧显示类型、面积、年降水量、国家/地区、坐标与简介；
- 分享链接支持 `?deserts=1`；边界为简化示意范围，面积为近似值，沙漠边缘会随季节与年份变化。

**雨林**

- 内置 13 个主要雨林：亚马孙、刚果、东南亚、婆罗洲、苏门答腊、新几内亚、大西洋沿岸、马达加斯加、昆士兰、中美洲、西非，以及太平洋西北与瓦尔迪维亚温带雨林；
- 雨林以半透明绿色范围面显示，区分热带雨林与温带雨林；
- 点击范围面，右侧显示类型、面积、气候、分布、坐标与简介；
- 分享链接支持 `?rainforests=1`；范围为简化示意，不是精确的生态区边界。

**草原**

- 内置 18 个主要草原：欧亚草原、北美大草原、南美潘帕斯、非洲稀树草原、萨赫勒、东非稀树草原、澳大利亚稀树草原、蒙古草原、青藏高寒草原、南非高草原、巴塔哥尼亚草原、潘诺尼亚草原、安第斯高山草原、印度河-恒河平原草原、坎特伯雷草原、西伯利亚森林草原、北美高草草原、南非卡鲁草原；
- 草原以半透明黄绿色范围面显示，区分温带草原、热带稀树草原、半干旱草原、高寒草原、洪泛草原与森林草原；
- 点击范围面，右侧显示类型、面积、气候、分布、坐标与简介；
- 分享链接支持 `?grasslands=1`；范围为简化示意，草原与荒漠、农田之间存在渐变带。

**冻土**

- 内置 8 个主要冻土区：西伯利亚连续冻土、阿拉斯加冻土、加拿大北部冻土、格陵兰冻土、青藏高原冻土、蒙古高原冻土、北欧冻土与南极无冰区冻土；
- 冻土以半透明蓝色范围面显示，区分连续冻土、不连续冻土与高海拔冻土；
- 点击范围面，右侧显示类型、面积、年均地温、分布、坐标与简介；
- 分享链接支持 `?permafrost=1`；范围为简化示意，冻土分布与地温会随气候变暖变化。

### 世界奇观图层

- 内置 151 条世界奇观数据（82 自然 + 69 人造），其中 150 条有坐标并绘制在地图上；国际空间站位于近地轨道，无固定地表坐标，不绘制；
- 按细分类型使用 8 种颜色：山地、水域、地质地貌、生态岛屿、极地冰川、宗教建筑、古迹城市、工程；低缩放自动聚合，放大后显示单点；
- 左侧工具栏“世界奇观”按钮或图层面板开关可整体隐藏/显示，带 8 组图例；
- 新增张掖丹霞、九寨沟、黄龙、可可西里、云冈石窟、丽江古城等 30 条，以及马特洪峰、巨人堤、白沙漠、罗赖马山、乞力马扎罗山、撒哈拉之眼、乌布苏盆地、精致拱门、多佛白崖、巧克力山、伊克·基尔天然井、巴黎圣母院、凡尔赛宫、科隆大教堂等 21 条；
- 点击标记，右侧弹出奇观详情卡：图片、类别、类型、地点、坐标和一段简介；
- 数据来自本机 `wonder-atlas` 清单（2026-11-29）；奇观图片按名称从求闻百科/百度百科加载，经本地 `/api/v1/city/image` 代理，失败显示类别占位。

### 地点信息与城市百科

点击地图、点击城市标注，或用骰子/`R` 随机传送后，右侧会打开地点信息栏：

- 逆地理编码得到的地点名、行政层级、类型与坐标；坐标可一键复制；
- 当前天气、体感/湿度/风/降水，以及未来 24 小时与 7 天预报；
- 地点与天气先返回，城市百科卡随后单独补载，不阻塞面板；
- 如果该点是城市，追加一张城市百科卡：
  - 求闻百科 / 百度百科城市图片，经本地 `/api/v1/city/image` 代理缓存（失败自动切百度图，仍失败才显示首字占位）；
  - 城市简介与首段百科摘要；
  - 国家/地区、人口、面积、海拔等结构化事实；
  - 百科条目链接与数据来源。
- 城市识别优先使用点击到的矢量城市标注；否则使用逆地理编码返回的 `city`。随机“城市”模式会直接使用城市名；
- 城市百科默认使用 **求闻百科**的摘要与图片，并用 **百度百科**补充人口、面积、行政区类别等事实；两者都失败时回退到 **Wikidata**；
- 不再拉取维基百科整页 HTML：旧链路要下载约 2 MB 页面并等待 Wikidata + Commons，单次常需 5–8 秒；新链路通常 **0.1–0.5 秒**；
- 文字结果在服务端缓存 15 分钟；图片经本地代理缓存 24 小时，避免图床防盗链/520；
- 点击会把坐标发给 Open-Meteo / BigDataCloud，把城市名发给求闻百科 / 百度百科 / Wikidata；不会上传收藏或足迹。

### 3D 地形与山体阴影

- 左侧“地形”按钮一键开启 3D 起伏与山体阴影，再点关闭并回正视角；
- 底图面板可分别开关“3D 地形”“山体阴影”，用滑块调整 1.0–3.0 倍夸张系数；
- 高程来自 AWS Terrain Tiles 的 Terrarium DEM（z0–15，无 key），经本地瓦片代理与缓存；
- 开启后可以右键拖动旋转、调整俯仰；状态会写入分享链接 `?terrain=1&hillshade=1`。

### 海拔高度

- 图层面板“海拔高度”开关，叠加 NASA GIBS **ASTER GDEM Color Shaded Relief** 彩色高程；
- 颜色从低海拔蓝绿、黄褐到高山灰白，图例标出 0 / 1000 / 2000 / 4000 / 6000 m；
- 支持 20%–100% 透明度，可与 3D 地形、山体阴影、影像底图叠加；
- 数据经本地瓦片代理与缓存，z0–12，无需 key；
- 开启后分享链接会带 `?elevation=1`，署名自动加入 NASA GIBS / ASTER GDEM。

### 测量与坐标

- 左侧尺子按钮打开测量面板，支持“距离”和“面积”；
- 点击地图加点，实时显示累计距离、球面面积与周长；支持撤销、清空，Esc 退出；
- 设置里可切换十进制、度分秒、度分三种坐标格式，状态栏与测量点同步。

### 天气、雷达与环境图层

- Open-Meteo：当前温度/体感/湿度/风/降水/云量/气压，24 小时逐小时，7 天预报；
- °C / °F，km/h / mph，mm / inch 联动；
- RainViewer 雷达回波，支持播放、暂停、拖动时间轴；
- NASA GIBS 卫星云图；
- 气温热力图 + 风场流线 + 空气质量（CAMS US AQI / PM2.5），按当前视野 12×9 网格采样；
- 网格服务端/前端各缓存 5 分钟，拖动地图不会疯狂请求。

### 街景

- 默认 KartaView，无需 key；可选 Mapillary（需要 token）；
- 打开左侧“街景”开关或顶部相机按钮，放大到街道级别（z ≥ 13）；
- 当前 500 米内可用照片显示为蓝点，点击打开查看器；
- 查看器支持上一张/下一张，键盘 `←` / `→` 翻页，`Esc` 关闭；
- 全景照片使用 Pannellum 做等距圆柱投影查看，可拖动环视；
- 只保留最近 12 张且图片实际可访问的记录。

### 高德地图 3D（可选）

如果你有高德开放平台的 **Web 端（JS API）Key** 和配套的**安全密钥 `securityJsCode`**，可以在设置里接入高德 3D 地图：

- 打开“设置 → 高德地图 3D”，填入 Key 与安全密钥，点击“打开 3D”；也可以直接点击左侧工具栏“高德 3D”按钮；
- 高德视图在独立全屏窗口中运行，支持 3D 俯仰、旋转、缩放、路网/卫星切换与实时路况；
- 打开时会自动把主地图中心从 **WGS-84** 转换为 **GCJ-02**，只影响高德视图；
- Key 和安全密钥只保存在本机 `localStorage`，不会写入仓库、不会上传到卧游后端；
- 关闭窗口或按 `Esc` 即可退出，主地图和现有图层不受影响；
- 设置中的“清除 Key”会删除本机保存的 Key 与安全密钥并清空输入框，更换 Key 后建议刷新页面。

限制与注意事项：

- 必须是 **Web 端（JS API）Key**；Web 服务 Key、Android/iOS Key 不能用于 JS API；
- JS API 2.0 需要安全密钥；如地图空白，检查 Key 类型、`securityJsCode` 和高德控制台的域名白名单（本机可加 `localhost` / `127.0.0.1`）；
- 高德视图是独立的伴生视图，卧游的河流、火山、盆地等图层不会叠加到高德地图上；
- 高德地图及其数据遵循高德的服务条款，商业或公开部署前请自行确认授权与审图要求；
- 不要把 Key 或安全密钥提交到 Git、截图或公开日志。

### 收藏、足迹与分享

- 顶栏星标打开“收藏与足迹”侧栏；
- “收藏当前视角”保存坐标、缩放、标题、备注，可编辑、删除、跳转；
- 收藏列表支持按标题/备注搜索，按最近添加、最早添加或标题排序；
- 可勾选单条或全选后批量删除；导入 GeoJSON 时自动跳过坐标与标题都相同的重复项，并提示数量；
- 地图停稳 2 秒后自动记录足迹，同一位置 5 分钟内只保留一条；
- 收藏可导出/导入 GeoJSON；
- 顶栏分享按钮把 `lat/lon/zoom/base/layer/compare/terrain` 写进链接并复制；
- 地址栏在移动地图后自动同步，刷新或分享都能复原视角。

### 离线导出与 PWA

- 左侧下载按钮打开“离线导出”，范围取当前视野，可选缩放级别与数据源；
- 服务端按 XYZ/TMS/WMTS 规则抓取瓦片，写入标准 MBTiles，再打包为 zip（含 README 与署名）；
- 默认上限 4000 张瓦片，超出会提示缩小范围；导出在后台执行，面板显示进度；
- 只有许可清晰的源默认允许导出（EOX、NASA GIBS、AWS DEM）；Esri/OSM 因条款限制默认禁止，可在 `sources.yaml` 显式设置 `exportable: true` 自行承担合规责任；
- 应用是 PWA：首次访问后缓存页面、脚本和本地数据，断网仍能打开界面；Service Worker 不缓存 `/api` 与 `/tiles`；
- 用浏览器“安装应用”即可把卧游放到桌面。

### 随机探索

- 顶栏骰子按钮：点击随机跳转；
- 悬停显示说明与快捷键 `R`；
- 按钮右侧下拉：**仅陆地 / 城市 / 任意**；
- “仅陆地”使用内置 Natural Earth 陆地多边形，不会掉海里；“城市”从 243 个城市点随机选；“任意”完全随机；
- 下拉与设置面板里的“随机传送”双向同步，状态保存在本机。

### 缓存与健康

- 设置面板按源列出缓存占用，可单源清空、清空全部、修改总预算、打开数据目录；
- 总预算默认 5120 MB；单源上限为总预算的 1/4，单源每写入 200 张触发一次全局占用检查（最多 30 秒一次）；
- 超限按最久未访问优先裁剪，并执行 `VACUUM` + WAL checkpoint 回收磁盘；
- 按日期命名的瓦片缓存自动清理 3 天前文件；
- 视口预取默认开启，可在设置中关闭；单次最多 96 张、最高 z16、并发 4，新视野会取消旧任务；服务端可用 `WOYOU_PREFETCH_ENABLED=0`、`WOYOU_PREFETCH_MAX_TILES`、`WOYOU_PREFETCH_MAX_ZOOM` 调整；
- 设置面板显示首屏地图就绪耗时、热瓦片平均耗时、命中率与上游平均延迟；
- 状态栏“源可用”打开健康面板，查看延迟与错误；
- 当前底图不可用，或同一底图 1 分钟内连续 3 次瓦片失败时，自动复检并切换备用底图。

### 界面与快捷键

- 全屏地图 + 顶部搜索/随机/单位/主题/设置；
- 左上角纵向图标栏：底图、标识、世界奇观、地点天气、离线、测量、自然地理特征（河流/火山/湖泊/山峰/盆地/沙漠/雨林/草原/冻土）、地形、高德 3D、收藏、气温/风场、空气质量、雷达、云图、街景；
- 右侧/底部按需出现天气卡片、收藏面板、健康面板、导出面板、测量面板；
- 快捷键：`/` 搜索、`R` 随机传送、`Esc` 关闭浮层；街景内 `←` / `→` 翻页。

---

## 快速开始

仓库里如果已经有准备好的虚拟环境 `proj_env`（Python 3.12）：

```bash
cd ~/repositories/woyou
source proj_env/bin/activate
pip install -e .
woyou
```

没有现成环境时：

```bash
python -m venv .venv
source .venv/bin/activate
pip install -e .
woyou
```

终端会显示启动面板并尝试打开系统浏览器。若没有自动打开，复制面板里的地址到浏览器。

常用参数：

```bash
woyou --port 8766          # 起始端口，被占用会自动顺延
woyou --no-browser         # 不自动打开浏览器
woyou --data-dir ./data    # 缓存与数据库目录
woyou --reload             # 开发模式，改代码自动重载
woyou --allow-lan --host 0.0.0.0   # 局域网访问；无鉴权，仅限可信网络
```

> 默认只监听 `127.0.0.1`。非回环地址必须显式加 `--allow-lan`，否则启动会被拒绝；该模式没有账号体系，请自行确认网络环境。

数据默认写入项目下的 `data/`：`tiles/*.mbtiles` 是瓦片缓存，`woyou.db` 保存设置、搜索缓存、收藏、足迹与源健康。该目录已被 `.gitignore` 忽略。

### 可选：Mapillary 街景

```bash
export WOYOU_MAPILLARY_TOKEN=你的token
woyou
```

设置里会出现“Mapillary”来源。token 只在服务端使用，不写入前端或 localStorage。

### 可选：本地离线包

把 `.pmtiles` 放到 `data/offline/`，在 `sources.yaml` 里加一个 `type: pmtiles` 的源，重启即可。示例见下文“配置数据源”。

### 开发

```bash
python -m pip install -e ".[dev]"   # pytest / ruff / build / twine / pre-commit
npm ci                              # jsdom / ESLint / Prettier
pre-commit install
make test                           # pytest + npm test
```

可选的真浏览器冒烟：

```bash
npx playwright install chromium
WOYOU_PYTHON=proj_env/bin/python npm run test:e2e
```

---

## 数据源与许可

| 数据源                                     | 用途                       | 许可 / 备注                                   |
| ------------------------------------------ | -------------------------- | --------------------------------------------- |
| OpenStreetMap                              | 街道底图                   | ODbL，需署名；遵守 tile usage policy          |
| Esri World Imagery / Street / Light / Topo | 影像、街道、地形           | Esri 条款；个人非商业、署名；默认禁止批量导出 |
| EOX Sentinel-2 cloudless                   | 年度无云影像               | CC 授权，需署名；确认对应年份条款             |
| NASA GIBS                                  | 每日真彩云图               | 免费开放，NASA 署名                           |
| AWS Terrain Tiles                          | 3D 地形 / 山体阴影         | Mapzen Terrarium，开放数据；需直连 S3         |
| NASA GIBS ASTER GDEM                       | 海拔彩色高程               | 公开数据，需署名；经本地代理缓存              |
| Natural Earth 50m rivers                   | 462 条主要河流线           | 公有领域；需署名                              |
| HydroBASINS level 3（HydroSHEDS / WWF）    | 292 个全球 3 级流域面      | 需署名；商业使用请核对 HydroSHEDS 条款        |
| OpenFreeMap / OpenMapTiles                 | 矢量地名与道路标注         | 免费、无 key；© OpenMapTiles © OpenStreetMap  |
| Open-Meteo                                 | 天气、地理编码             | 免费、无 key；天气数据 CC BY 4.0              |
| Open-Meteo Air Quality                     | 空气质量                   | 免费、无 key；CAMS 数据                       |
| BigDataCloud                               | 中文逆地理编码             | 免费客户端接口，无需 key                      |
| Photon                                     | 地理编码兜底               | OSM 数据，遵守使用政策                        |
| RainViewer                                 | 雷达回波                   | 免费公共 API，瓦片支持 CORS                   |
| KartaView                                  | 街景照片                   | 免费读取 API，无需 key；覆盖稀疏              |
| Mapillary（可选）                          | 街景照片                   | 需 access token；全景可环视                   |
| 求闻百科                                   | 城市摘要、图片             | CC BY-SA；官方 MediaWiki API；链接回条目      |
| 百度百科                                   | 人口/面积/行政区等事实补充 | 内容版权百度；公开接口，可能限流或变更        |
| Wikidata / Commons                         | 兜底事实与图片             | CC0 / 各图片许可；链接回 Commons              |
| Natural Earth                              | 陆地/城市随机数据          | 公有领域；110m 简化数据                       |
| 世界奇观清单                               | 151 条奇观坐标与简介       | 本机 wonder-atlas 数据 + 编辑增补；2026-11-29 |
| 世界主要火山清单                           | 93 座火山坐标与简介        | 编辑整理，参考 Smithsonian GVP / USGS；近似值 |
| 全球主要湖泊清单                           | 54 个湖泊坐标与简介        | 编辑整理，参考公开地理资料；近似值            |
| 全球主要山峰与山脉清单                     | 111 条山峰/山脉坐标与简介  | 编辑整理，参考公开地理资料；近似值            |
| 世界主要盆地清单                           | 28 个盆地范围与简介        | 编辑整理，参考公开地理资料；边界为简化示意    |
| 世界主要沙漠清单                           | 34 个沙漠范围与简介        | 编辑整理，参考公开地理资料；边界为简化示意    |
| 世界主要雨林清单                           | 13 个雨林范围与简介        | 编辑整理，参考公开地理资料；边界为简化示意    |
| 世界主要草原清单                           | 18 个草原范围与简介        | 编辑整理，参考公开地理资料；边界为简化示意    |
| 世界主要冻土清单                           | 8 个冻土范围与简介         | 编辑整理，参考公开地理资料；边界为简化示意    |
| 高德地图 JS API（可选）                    | 3D 底图、楼块、卫星、路况   | 需 Web 端 Key + 安全密钥；受高德服务条款约束  |

> **CARTO** 自 2026 年起要求所有栅格瓦片携带 API Key，未配置时返回 “API KEY REQUIRED” 占位图，因此默认源已移除。若你有 key，可在 `sources.yaml` 加回，并在 URL 后追加 `?api_key=你的key`。

> **Esri / OSM**：默认只做本机显示缓存，且默认禁止离线批量导出。其条款对缓存、批量下载与再分发有限制；如需关闭缓存，在对应条目设置 `cache: false`。离线导出上限 4000 张，仅供个人使用，不要重新分发。

> `tile.openstreetmap.org` 在部分网络下不可达，默认改用 `tile.openstreetmap.de`。中国区域如需合规底图，建议自行申请天地图 key。

---

## 配置数据源

`sources.yaml` 是默认配置的覆写层：同 `id` 覆盖默认值，新 `id` 追加。改完重启 `woyou`。

常用字段：

| 字段          | 说明                                           |
| ------------- | ---------------------------------------------- |
| `id` / `name` | 唯一标识、显示名                               |
| `type`        | `raster` / `raster-dem` / `vector` / `pmtiles` |
| `protocol`    | `xyz` / `tms` / `wmts`                         |
| `url`         | XYZ 模板；WMTS 的 KVP 基地址；支持 `{s}`       |
| `subdomains`  | `{s}` 子域列表                                 |
| `wmts`        | `layer/style/tilematrixset/format/params`      |
| `path`        | PMTiles 本地路径（相对 `data/` 或绝对）        |
| `layers`      | 矢量瓦片/PMTiles 的 MapLibre style 片段        |
| `encoding`    | DEM 编码（当前 `terrarium`）                   |
| `cache`       | 是否允许落盘                                   |
| `exportable`  | 是否允许离线批量导出                           |
| `group`       | `annual` 表示年度时间轴图层                    |

```yaml
# TMS
- id: my-tms
  name: 我的 TMS
  url: "https://example.com/{z}/{x}/{y}.png"
  protocol: tms
  category: base
  max_zoom: 18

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

# 本地栅格 PMTiles
- id: offline-raster
  name: 本地离线影像
  type: pmtiles
  path: offline/city.pmtiles
  category: base
  max_zoom: 14

# 本地矢量 PMTiles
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

矢量瓦片也可以直接用 `type: vector` + `url`，并附带 `layers`。PMTiles 由后端按 z/x/y 读取，不需要额外的 JS 协议或公网服务；当前只支持 v3。

---

## 技术方案

```text
浏览器（http://127.0.0.1:8765）
  Jinja2 + 原生 ES Module + MapLibre GL JS
  ├─ 地图 / 图层 / 天气 / 地形 / 测量 / 收藏 / 街景
  └─ PWA：manifest + Service Worker（仅应用壳）
        │ 同源请求，无 CORS
FastAPI（Python 3.11+）
  ├─ /tiles/{source}/{z}/{x}/{y}   瓦片代理 + 缓存 + PMTiles
  ├─ /api/v1/*                     天气/网格/搜索/街景/地点/收藏/导出
  ├─ /manifest.webmanifest /sw.js  PWA
  └─ SQLite + MBTiles
       设置 / 搜索缓存 / 健康 / 收藏 / 足迹
       瓦片缓存 / 离线导出包
```

| 层       | 选型                                                   |
| -------- | ------------------------------------------------------ |
| Web 框架 | FastAPI + Uvicorn                                      |
| 页面     | Jinja2 + 原生 ES Module（无 Node 构建）                |
| 地图     | MapLibre GL JS 4.7.1（本地 vendored）                  |
| 标注     | OpenFreeMap 矢量瓦片（OpenMapTiles schema）            |
| 地形     | MapLibre terrain + AWS Terrarium DEM                   |
| 街景全景 | Pannellum 2.5.6（本地 vendored）                       |
| 叠加绘制 | Canvas 2D（热力图、风场粒子）                          |
| HTTP     | httpx（连接池、超时、重试）                            |
| 缓存     | MBTiles（SQLite，WAL，全局预算）                       |
| 数据库   | sqlite3 标准库                                         |
| 配置     | pydantic-settings + PyYAML                             |
| 测试     | pytest + MockTransport + jsdom + Playwright            |
| CI       | GitHub Actions（Python/Node 矩阵、ruff、打包、浏览器） |

**瓦片请求**：只接受配置里的 source id，不接受任意 URL；命中 MBTiles 直接返回；未命中的同一瓦片并发请求合并为一次上游抓取（单飞），按协议拼 URL、校验后写入缓存；失败返回 502 并记录健康状态。地图停稳后，前端还会请求 `/api/v1/prefetch` 预热视野附近的瓦片。

---

## 项目结构

```text
woyou/
  __main__.py            # CLI：启动服务 + 打开浏览器
  app.py                 # FastAPI 生命周期、路由、PWA
  config.py              # 环境变量与数据目录
  sources.py             # 数据源模型、YAML、协议 URL
  db.py                  # SQLite：设置/搜索缓存/健康/收藏/足迹
  api/
    bookmarks.py         # 收藏 / 足迹
    cache.py             # 缓存统计/清理/预算
    export.py            # 离线区域导出任务
    prefetch.py          # 视口预取后台任务（限流/取消）
  tiles/
    cache.py             # MBTiles + 全局预算/清理
    proxy.py             # 瓦片代理 + 单飞 + 健康探测
    metrics.py           # 瓦片命中/延迟/预取指标
    pmtiles.py           # PMTiles v3 读取（内置）
  providers/
    weather.py radar.py grid.py geocode.py streetview.py encyclopedia.py
  static/
    css/style.css
    js/app.js map.js overlays.js bookmarks.js compare.js
       imagery.js health.js measure.js prefetch.js areas.js amap.js
    data/                # Natural Earth 陆地/城市/国家 + wonders/rivers/volcanoes/lakes/mountains/basins/deserts/rainforests/grasslands/permafrost.json
    vendor/              # maplibre / pannellum
    sw.js manifest.webmanifest icon-*.png
  templates/index.html
sources.yaml
tests/                   # pytest + jsdom + fixtures + e2e
package.json             # 前端开发工具链
.github/workflows/ci.yml
pyproject.toml
CHANGELOG.md
README.md
data/                    # 运行时生成，gitignore
```

---

## 开发、测试与发布

- 后端：**75 个 pytest 用例**，覆盖 provider 解析、缓存裁剪与预算、sources 合并、代理错误码、瓦片单飞与预取、收藏去重/批量删除、导出取消、安全边界、河流/火山/湖泊/山峰/盆地/沙漠/雨林/草原/冻土/奇观数据、PWA、打包与性能预算；
- 前端：jsdom 交互回归覆盖图层、自然地理特征（河流/火山/湖泊/山峰/盆地/沙漠/雨林/草原/冻土）、天气、收藏搜索/排序/批量删除、视口预取、时间轴、对比、测量、地形、导出、随机传送；
- 真浏览器：Playwright 冒烟，含“地图未就绪时点击随机按钮”的回归；CI 固定 Ubuntu 24.04（Playwright 1.50.1 尚不支持 Ubuntu 26.04）；
- 高德 3D：jsdom 覆盖 Key 保存、缺 Key 提示、3D 视图创建、中心同步、关闭销毁与 WGS-84→GCJ-02 转换；
- 代码规范：`ruff check .`、ESLint、Prettier；
- CI：Python 3.11–3.13、Node 20/22、wheel 构建 + `twine check`、Playwright；
- 版本号唯一来源 `woyou/__version__`，由测试保证 README/CHANGELOG/plan/package.json 一致。

```bash
make lint       # ruff + ESLint
make test       # pytest + npm test
make build      # python -m build
```

---

## 性能与边界

实测（本机、国内网络、无代理）：

- 命中本地缓存的瓦片约 **2–5 ms**；
- 冷瓦片上游约 **0.8–8 s**，取决于源；OSM 在当前网络明显慢于 Esri；
- 浏览器对同一 origin 只有 6 条连接，首屏瓦片数量会直接决定体感；
- 矢量标注低缩放 PBF 约 776 KB，中文字体分片 190–210 KB，因此标注延迟加载；
- 启动健康检查会探测 10 个源，已延后到底图瓦片稳定后执行；
- 同一瓦片的并发请求由后端合并，命中缓存时额外带 `Server-Timing: cache;dur=…`；
- 静态资产预算（测试强制执行）：单文件 JS ≤ 128 KiB、自有 JS ≤ 240 KiB、CSS ≤ 60 KiB、首屏壳资源 ≤ 1280 KiB；
- 当前首屏壳资源（自有 JS + CSS + vendored MapLibre/Pannellum）约 **1.2 MB**（未压缩）；`rivers.json` 约 **5.0 MB**，火山/湖泊/山峰/盆地/沙漠/雨林/草原/冻土数据分别约 **42 / 22 / 51 / 33 / 34 / 14 / 19 / 8 KB**，全部懒加载。

已知边界：

- 只监听 `127.0.0.1`，不做公网/多用户；非回环监听需显式 `--allow-lan`；
- 环境图层是 12×9 采样网格，不是高分辨率瓦片；气温/AQI 为模型数据；
- 街景覆盖稀疏，中国境内尤其少；Mapillary 需要 token；
- PWA 只缓存应用壳，不缓存瓦片；离线底图请用导出的 MBTiles 或本地 PMTiles；
- PMTiles 只支持 v3；矢量 PMTiles 必须提供 `layers`；
- AWS DEM 在部分网络不可达，可在 `sources.yaml` 替换；
- 城市百科通常 0.1–0.5 秒（求闻 + 百度）；两者失败时 Wikidata 兜底约 2–4 秒，之后走 15 分钟缓存；摘要失败时只有短描述与事实；
- 世界奇观为 150 个代表坐标，不是精确边界/入口；国际空间站无固定坐标未绘制；
- 河流线为 50m 全球概化数据，不是航道/边界；流域面为 HydroBASINS 3 级简化数据，仅作全球概览；
- 火山清单为编辑整理的代表性条目，坐标、海拔与最近喷发时间为近似值，不作为灾害监测或科研依据；
- 湖泊与山峰/山脉清单同样为编辑整理的代表性条目，面积、深度、海拔与坐标均为近似值；
- 盆地、沙漠、雨林、草原与冻土为简化示意范围，不是精确的地质、流域、生态区或自然地理边界，面积与气候数据为近似值；
- 高德 3D 依赖高德 JS API 与网络；Key/安全密钥只在本机浏览器，主地图不会变成 GCJ-02；
- 奇观图片依赖网络百科，失败时显示类别占位；
- 视口预取只预热最高 z16 的当前底图，不预取矢量瓦片和 PMTiles；缓存超预算时自动停止；
- 没有 3D 建筑、STAC 时序、Kiwix 离线百科；这些在 backlog 中，不承诺时间；
- 离线导出默认禁止 Esri/OSM，且上限 4000 张；
- 中国区域若使用天地图，请自行申请 key 并遵守条款；WGS-84 与 GCJ-02 不混用。

---

## 版本与发行

- 当前版本：**v1.0.0**（2026-12-12），首个正式发行版；
- 版本唯一来源：`woyou/__init__.py`，`pyproject.toml` 动态读取，`package.json` 同步；
- 发行流程：更新版本 → 更新 `CHANGELOG.md` → 全量测试 → 打 tag → 构建 wheel → GitHub Release；
- 前端模块使用 `?v=1.0.0` 缓存参数，Service Worker 缓存名为 `woyou-shell-v27`；
- 1.x 版本保持现有 URL、配置文件和本地数据目录兼容，破坏性变更只进入 2.0。

---

## 文档

- [CHANGELOG.md](CHANGELOG.md) — 按版本汇总的变更
- `plan.md` — 本地开发计划，已从 Git 移除，不随仓库分发
- `document.md` — 本地开发记录，已从 Git 移除，不随仓库分发
- [LICENSE](LICENSE) — MIT

---

## 边界与合规

- **个人使用**：只监听 `127.0.0.1`，不部署公网，不做多用户，不提供托管服务；非回环监听必须显式加 `--allow-lan`。
- **本机接口防护**：服务校验 `Host` 与写请求的 `Origin`/`Sec-Fetch-Site`，并附带 `nosniff`、`DENY` 等响应头，降低 DNS rebinding 与跨站写入风险。
- **尊重数据条款**：保留完整署名，不批量下载、不再分发瓦片；禁止缓存/导出的源只做透传或直接禁用。
- **中国区域**：如需合规底图，建议接入天地图；使用前自行确认测绘与地图审核要求。
- **用途限制**：仅供地理观察与学习，不作为测绘、导航或决策依据。
- **不含 Google 瓦片**：不实现任何绕过条款的抓取。

---

## 许可

代码 MIT。数据与影像遵循各自许可，详见上表与各源 attribution。

## 致谢

OpenStreetMap 贡献者、Copernicus / ESA、NASA GIBS、Esri、EOX、Open-Meteo、RainViewer、KartaView、Mapillary、OpenFreeMap、Protomaps、Natural Earth、Mapzen / AWS，以及所有把地理数据开放出来的人。

> 山川之美，古来共谈。今以寸屏，卧而游之。
