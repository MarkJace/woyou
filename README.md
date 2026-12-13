# 卧游 · Woyou

> 不出户，游天下。
>
> 一个本地运行、无需代理的个人地理探索台。

**v1.0.0** · Python 3.11+ · MIT · 单用户 / 默认只监听 `127.0.0.1`

---

## 目录

- [这是什么](#这是什么)
- [主要能力](#主要能力)
- [系统要求](#系统要求)
- [下载与安装](#下载与安装)
- [发行与 Release](#发行与-release)
- [第一次启动](#第一次启动)
- [配置](#配置)
- [使用指南](#使用指南)
- [数据、缓存与离线](#数据缓存与离线)
- [常见问题](#常见问题)
- [数据源与许可](#数据源与许可)
- [技术方案](#技术方案)
- [开发、测试与构建](#开发测试与构建)
- [升级、卸载与版本](#升级卸载与版本)
- [边界与合规](#边界与合规)
- [文档与许可](#文档与许可)

---

## 这是什么

**卧游**把全球卫星影像、街道地图、地形、天气、雷达、街景和地点信息，收进一个在浏览器里打开的个人界面。

它不是地图服务，也不是面向公众的网站：

- 只在本机运行，默认监听 `127.0.0.1`；
- 不需要账号，不上传收藏或足迹；
- 一条命令启动，浏览器打开本地地址；
- 默认数据源尽量选择当前网络可直连、无需 key 的服务。

v1.0.0 是首个正式发行版。日常可以叫 **v1.0**，精确版本是 `1.0.0`；版本号遵循 SemVer，1.x 保持现有 URL、配置文件和本地数据目录兼容。

---

## 主要能力

### 地图与影像

- **18 个注册数据源**：6 个常规底图、8 个 Sentinel-2 年度无云影像、GIBS 云图、AWS DEM、GIBS 彩色海拔、1 个内部无标识底图；
- 街道地图、卫星影像、地形图、浅色底图与多源合成；
- OpenFreeMap 矢量中文标注，底图空闲后再加载，减少首屏压力；
- 3D 地形、山体阴影与夸张系数；
- 独立海拔高度图层；
- 年度影像时间轴与左右卷帘对比；
- TMS、WMTS、`{s}` 子域、矢量瓦片与本地 PMTiles 配置。

### 自然地理特征

左侧“自然地理特征”面板提供九个可独立开关的图层：

| 图层 | 数量 | 形态 |
|---|---:|---|
| 主要河流 | 462 条河流线 | 线 + 流域面 |
| 流域 | 292 个流域面 | 面 |
| 世界主要火山 | 93 座 | 点 |
| 世界主要湖泊 | 54 个 | 点 |
| 山峰与山脉 | 111 条 | 点 |
| 世界主要盆地 | 28 个 | 简化范围面 |
| 世界主要沙漠 | 34 个 | 简化范围面 |
| 世界主要雨林 | 13 个 | 简化范围面 |
| 世界主要草原 | 18 个 | 简化范围面 |
| 世界主要冻土 | 8 个 | 简化范围面 |

点击标记或范围可查看类型、面积、海拔/气候、国家地区、坐标和简介。所有自然地理数据均为编辑整理或简化示意，不作为科研、导航或灾害判断依据。

### 天气、街景与环境

- 当前天气、24 小时与 7 天预报；
- 雷达回波、卫星云图、气温热力图、风场、空气质量；
- KartaView 街景；Mapillary 作为可选后端；
- 全景照片支持自由环视。

### 个人数据与工具

- 收藏视角、记录足迹、搜索/排序/批量删除；
- GeoJSON 导入导出、重复导入跳过；
- 分享链接复制与恢复视角；
- 距离/面积测量，十进制/度分秒/度分坐标；
- 按钮或 `R` 键随机传送，可选仅陆地、城市或任意位置；
- 当前视野导出 MBTiles zip；
- PWA 安装；
- 缓存统计、预算、清理与数据源健康检查；
- 视口预取与同瓦片并发合并（单飞）；
- **可选高德 3D**：填入高德 Web 端 JS API Key 与安全密钥后，打开全屏 3D 地图，支持楼块、俯仰旋转、卫星/路网与实时路况。

---

## 系统要求

| 项 | 要求 |
|---|---|
| Python | wheel / 源码需要 **3.11 / 3.12 / 3.13**；Windows exe 与 Linux tar.gz 便携包不需要 |
| 浏览器 | Chrome、Edge、Firefox、Safari 等现代浏览器；3D 地形与高德 3D 需要 WebGL2 |
| 网络 | 默认底图、天气、街景均需联网；高德 3D 需能访问 `webapi.amap.com` |
| 磁盘 | 默认缓存预算 5120 MB；首次运行不需要预下载 |
| Node.js | **运行不需要**；只有跑前端测试、ESLint/Prettier 时需要 Node 20/22 |
| 操作系统 | Linux、macOS、Windows；WSL 也可运行 |

默认端口是 `8765`。端口被占用时会自动向后寻找可用端口（最多 20 个）。

---

## 下载与安装

卧游的正式发布渠道是 **GitHub Releases**，不依赖在线包索引。Windows/Linux 普通用户优先下载免 Python 的便携包；需要 pip 管理环境时用 wheel；想改代码时从源码安装。

仓库地址：

- 主页：<https://github.com/MarkJace/woyou>
- 发布页：<https://github.com/MarkJace/woyou/releases>
- 克隆：`https://github.com/MarkJace/woyou.git`

### 先选发行文件

- Windows：优先 `woyou-1.0.0-windows-x64.zip`，不想解压就用 `woyou-1.0.0-windows-x64.exe`；
- Linux：优先 `woyou-1.0.0-linux-x86_64.tar.gz`；
- 想用 pip 管理：用 `woyou-1.0.0-py3-none-any.whl`；
- 想审计或自行构建：用 `woyou-1.0.0.tar.gz` 源码包。

完整的发行资产、大小、校验和与发布流程见下一节 [发行与 Release](#发行与-release)。

### 方式一：Windows 便携版（不需要 Python）

1. 下载 `woyou-1.0.0-windows-x64.zip`；
2. 解压到任意可写目录；
3. 双击 `woyou.exe`，或双击 `start.bat`；
4. 浏览器会自动打开 `http://127.0.0.1:8765`；
5. 保持控制台窗口运行，关闭窗口或按 `Ctrl+C` 停止。

如果只想拿一个文件，也可以直接下载 `woyou-1.0.0-windows-x64.exe`，放到可写目录后双击。

注意：

- exe 未做代码签名，Windows SmartScreen 可能提示；确认来源可信后选择“更多信息 → 仍要运行”；
- 默认数据目录是 `%USERPROFILE%\.local\share\woyou`，可用：

  ```powershell
  .\woyou.exe --data-dir C:\woyou-data
  ```

- 首次启动 Windows 防火墙可能询问；卧游默认只监听 `127.0.0.1`，不需要公网放行；
- 部分杀毒软件会对 PyInstaller 单体 exe 产生误报；介意的话用 wheel 安装。

### 方式二：Linux 便携版（不需要 Python）

```bash
tar -xzf woyou-1.0.0-linux-x86_64.tar.gz
cd woyou-1.0.0-linux-x86_64
chmod +x woyou
./woyou
```

- 内置 Python 运行时，不需要系统 Python；
- 在 Ubuntu 24.04 x86_64 下构建；较旧的 glibc 系统可能无法运行，请改用 wheel 或源码；
- 默认数据目录 `~/.local/share/woyou`，可用 `--data-dir` 指定；
- 包内的 `sources.yaml` 是示例配置，不需要定制时可以删除。

### 方式三：wheel（需要 Python）

1. 打开 <https://github.com/MarkJace/woyou/releases>；
2. 下载 `woyou-1.0.0-py3-none-any.whl`；
3. 创建独立虚拟环境并安装：

   **Linux / macOS**

   ```bash
   python3 -m venv ~/.venvs/woyou
   source ~/.venvs/woyou/bin/activate
   python -m pip install --upgrade pip
   pip install ~/Downloads/woyou-1.0.0-py3-none-any.whl
   woyou --version
   ```

   **Windows PowerShell**

   ```powershell
   py -3.12 -m venv .venv   # 换成你安装的 3.11/3.12/3.13
   .\.venv\Scripts\Activate.ps1
   python -m pip install --upgrade pip
   pip install .\woyou-1.0.0-py3-none-any.whl
   woyou --version
   ```

   如果 PowerShell 禁止执行激活脚本，可先执行：

   ```powershell
   Set-ExecutionPolicy -Scope Process -ExecutionPolicy Bypass
   ```

4. 看到 `卧游 Woyou 1.0.0` 即安装成功。

> 如果下载页缺少某个文件，使用源码包安装，或按“构建 wheel”一节自行构建。

### 方式四：从源码安装（开发者 / 想改代码）

```bash
git clone https://github.com/MarkJace/woyou.git
cd woyou
python3 -m venv .venv
source .venv/bin/activate
python -m pip install --upgrade pip
pip install -e .
woyou --version
```

如果 Linux 提示缺少 `venv`：

```bash
# Debian / Ubuntu
sudo apt install python3-venv
# Fedora
sudo dnf install python3-virtualenv
```

Windows：

```powershell
git clone https://github.com/MarkJace/woyou.git
cd woyou
py -3.12 -m venv .venv   # 换成你安装的 3.11/3.12/3.13
.\.venv\Scripts\Activate.ps1
python -m pip install --upgrade pip
pip install -e .
woyou --version
```

说明：

- `pip install -e .` 是**可编辑安装**，修改源码后立即生效，数据默认写到项目下的 `data/`；
- `pip install .` 是普通安装，代码复制到虚拟环境，数据默认写到用户目录；
- 安装会包含模板、静态脚本、自然地理数据、PWA 资源，**不需要 Node 构建**；
- 如果 `woyou` 命令不可用，用 `python -m woyou` 作为等价入口。

### 没有 `git` 时

在 GitHub 页面点击 **Code → Download ZIP**，解压后进入目录，再执行上面的 `python -m venv` 与 `pip install -e .`。

### 构建 wheel

```bash
python -m pip install build
python -m build
```

产物在 `dist/`：

```text
dist/woyou-1.0.0-py3-none-any.whl
dist/woyou-1.0.0.tar.gz
```

安装 wheel：

```bash
pip install dist/woyou-1.0.0-py3-none-any.whl
```

### 验证安装

```bash
woyou --version
# 卧游 Woyou 1.0.0
```

或：

```bash
python -c "import woyou; print(woyou.__version__)"
# 1.0.0
```

---

## 发行与 Release

### 当前正式发行

| 项 | 值 |
|---|---|
| 版本 | **v1.0.0**（精确版本 `1.0.0`） |
| 发布日期 | 2026-12-12 |
| 发布渠道 | GitHub Releases |
| 发布页 | <https://github.com/MarkJace/woyou/releases> |
| 校验文件 | `SHA256SUMS.txt` |
| 发布说明 | `RELEASE-1.0.0.md` |

v1.0.0 是首个正式发行版，1.x 保持现有 URL、配置文件和本地数据目录兼容。

### 发行资产

| 文件 | 平台 | 需要 Python | 大小 | 说明 |
|---|---|---|---:|---|
| `woyou-1.0.0-windows-x64.zip` | Windows x64 | 否 | 19 MB | 便携包：exe + 说明 + 示例配置 |
| `woyou-1.0.0-windows-x64.exe` | Windows x64 | 否 | 19 MB | 单文件 exe，双击运行 |
| `woyou-1.0.0-linux-x86_64.tar.gz` | Linux x86_64 | 否 | 26 MB | 便携包：内置 Python 运行时 |
| `woyou-1.0.0-py3-none-any.whl` | 任意 | 是，3.11+ | 1.9 MB | pip 安装包，含模板/静态数据/PWA |
| `woyou-1.0.0.tar.gz` | 任意 | 是，3.11+ | 2.0 MB | 源码包，可审计或自行构建 |
| `SHA256SUMS.txt` | 任意 | — | 0.5 KB | 五个发行文件的 SHA256 |
| `RELEASE-1.0.0.md` | 任意 | — | 2.7 KB | 发行说明与安装提示 |

说明：

- `release/` 是本地构建目录，已加入 `.gitignore`，不随仓库同步；
- 发行文件上传到 GitHub Release 后，用户才可以从发布页直接下载；
- Windows exe 未做代码签名，SmartScreen 可能提示；Linux 便携包在 Ubuntu 24.04 x86_64 下构建，较旧 glibc 请使用 wheel；
- 便携包内置 Python，不需要系统 Python；wheel 和源码包需要 Python 3.11+；
- 高德 3D 的 Key/安全密钥不在任何发行文件中，由用户在本机设置中填写。

### 校验下载文件

Linux / macOS：

```bash
sha256sum -c SHA256SUMS.txt
```

Windows PowerShell：

```powershell
Get-FileHash .\woyou-1.0.0-windows-x64.zip -Algorithm SHA256
```

`SHA256SUMS.txt` 中的文件名是相对路径，应与下载的文件放在同一目录后执行。

### 发布到 GitHub Release（维护者）

1. 确认版本一致：

   ```bash
   grep '__version__' woyou/__init__.py
   node -e "console.log(require('./package.json').version)"
   ```

2. 构建 Python 包：

   ```bash
   python -m pip install build twine
   python -m build --outdir release
   python -m twine check release/woyou-1.0.0-py3-none-any.whl release/woyou-1.0.0.tar.gz
   ```

3. 构建便携包：

   - Windows x64：在 Windows 或 Wine + Windows Python 下用 PyInstaller 构建 `woyou.exe`；
   - Linux x86_64：在 Linux 下用 PyInstaller 构建 `woyou`；
   - 将 exe/二进制、`README.md`、`LICENSE`、`sources.yaml` 和对应说明一起打包为 zip/tar.gz。

4. 生成校验和：

   ```bash
   cd release
   sha256sum woyou-1.0.0-py3-none-any.whl \
     woyou-1.0.0.tar.gz \
     woyou-1.0.0-linux-x86_64.tar.gz \
     woyou-1.0.0-windows-x64.zip \
     woyou-1.0.0-windows-x64.exe > SHA256SUMS.txt
   ```

5. 提交代码并打 tag：

   ```bash
   git add .
   git commit -m "release: v1.0.0"
   git tag -a v1.0.0 -m "Woyou v1.0.0"
   git push origin master --tags
   ```

6. 在 GitHub 创建 Release：

   - 选择 tag `v1.0.0`；
   - 标题：`卧游 Woyou v1.0.0`；
   - 说明：粘贴 `release/RELEASE-1.0.0.md`；
   - 上传 `release/` 下的 whl、tar.gz、exe、zip 和 `SHA256SUMS.txt`；
   - 发布后检查下载链接和校验和。

> `release/` 不进入 Git，因此 tag 只记录源码；发行文件需要单独上传到 Release。

### 兼容与支持

- 1.x 保持现有 URL 参数、`sources.yaml` 字段和本地数据目录兼容；
- 破坏性变更只进入 2.0；
- Windows 便携包目前是 x64，未提供 arm64；
- Linux 便携包目前是 x86_64；
- 没有自动更新器；升级请下载新版本覆盖程序，数据目录默认保留。

---

## 第一次启动

### 启动

```bash
woyou
```

终端会显示类似：

```text
========================================================
  卧游 Woyou  v1.0.0
  http://127.0.0.1:8765
  按 Ctrl+C 停止
========================================================
```

浏览器通常会自动打开。如果没有自动打开，复制终端里的地址到浏览器。

启动后检查：

```bash
curl http://127.0.0.1:8765/healthz
# {"ok":true,"version":"1.0.0"}
```

### 停止

在运行 `woyou` 的终端按 **Ctrl+C**。

### 不自动打开浏览器

```bash
woyou --no-browser
```

适合服务器、WSL、远程终端或你习惯自己开浏览器的情况。

### 第一次使用建议

1. 先切到“卫星影像”或“街道地图”，确认底图能加载；
2. 打开“自然地理特征”，试一个河流/湖泊/盆地图层；
3. 点击地图任意位置，确认右侧地点信息与天气卡片；
4. 在设置里检查缓存目录、缓存预算和坐标格式；
5. 如果要长期使用，用 `--data-dir` 固定数据目录，方便备份。

### 数据目录

不同安装方式默认位置不同：

| 安装方式 | 默认数据目录 |
|---|---|
| `pip install -e .`（源码可编辑） | 项目下的 `data/` |
| `pip install .` / wheel | 用户目录下的 `.local/share/woyou` |
| 显式指定 | `--data-dir` 或 `WOYOU_DATA_DIR` |

数据目录包含：

```text
data/
  woyou.db              # 设置、搜索缓存、收藏、足迹、源健康
  tiles/
    <source>.mbtiles    # 按数据源拆分的瓦片缓存
  offline/              # 你手动放置的 PMTiles（可选）
```

设置面板可以查看实际目录并直接打开。建议把数据目录放在可写、空间充足的位置：

```bash
woyou --data-dir ~/woyou-data
```

---

## 配置

配置分三层：

1. **命令行参数**：临时覆盖启动行为；
2. **环境变量 / `.env`**：端口、数据目录、Mapillary token、缓存与预取；
3. **`sources.yaml`**：底图、影像、WMTS/WMTS/PMTiles 等数据源。

### 命令行参数

| 参数 | 默认值 | 说明 |
|---|---|---|
| `--host` | `127.0.0.1` | 监听地址；非回环地址需要 `--allow-lan` |
| `--port` | `8765` | 起始端口；被占用时自动顺延 |
| `--data-dir` | 见上表 | 缓存与数据库目录 |
| `--no-browser` | 否 | 不自动打开浏览器 |
| `--reload` | 否 | 开发模式，代码变更自动重载 |
| `--allow-lan` | 否 | 允许非回环监听；**无账号鉴权**，仅限可信网络 |
| `--version` | — | 打印版本并退出 |

示例：

```bash
woyou --port 9000
woyou --data-dir /mnt/data/woyou
woyou --no-browser --port 8766
woyou --host 0.0.0.0 --allow-lan   # 仅限可信局域网
```

> 默认只接受 `127.0.0.1` / `localhost` 的 Host，避免 DNS rebinding。`--allow-lan` 会让局域网内其他设备访问服务，且没有登录鉴权；不要在公共网络使用。

### 环境变量与 `.env`

所有服务端设置使用 `WOYOU_` 前缀。可以在启动目录创建 `.env`：

```ini
# .env 示例：不要提交真实 token
# WOYOU_DATA_DIR=/home/me/woyou-data
# WOYOU_MAPILLARY_TOKEN=your-mapillary-token
# WOYOU_CACHE_MAX_MB=5120
# WOYOU_PREFETCH_ENABLED=1
```

`.env` 从**当前启动目录**读取；如果你在别的目录启动，请把 `.env` 放过去，或用 shell 环境变量。

常用变量：

| 变量 | 默认值 | 说明 |
|---|---|---|
| `WOYOU_DATA_DIR` | 见数据目录 | 数据目录 |
| `WOYOU_MAPILLARY_TOKEN` | 空 | Mapillary access token；仅服务端使用 |
| `WOYOU_CACHE_MAX_MB` | `5120` | 瓦片缓存总预算（MB） |
| `WOYOU_EXPORT_MAX_TILES` | `4000` | 单次离线导出上限 |
| `WOYOU_REQUEST_TIMEOUT` | `12` | 上游请求超时（秒） |
| `WOYOU_PREFETCH_ENABLED` | `1` | 是否启用视口预取 |
| `WOYOU_PREFETCH_MAX_TILES` | `96` | 单次预取上限 |
| `WOYOU_PREFETCH_MAX_ZOOM` | `16` | 预取最高层级 |
| `WOYOU_SOURCES` | 空 | 自定义 `sources.yaml` 路径；建议用 shell export 设置 |
| `WOYOU_ALLOWED_HOSTS` | 本机列表 | Host 白名单，JSON 数组；一般用 `--allow-lan` 代替 |

> 监听地址、端口、是否自动打开浏览器以命令行参数 `--host` / `--port` / `--no-browser` 为准；当前启动器会用这些参数覆盖环境中的对应值，避免误配置。

示例：

```bash
export WOYOU_MAPILLARY_TOKEN=your-token
export WOYOU_DATA_DIR=$HOME/woyou-data
woyou
```

### 自定义数据源 `sources.yaml`

`sources.yaml` 是内置数据源的**覆写层**：

- 同 `id`：覆盖内置默认值；
- 新 `id`：追加新数据源；
- 修改后重启 `woyou` 生效；
- 只添加许可清晰、允许直接访问的源。

查找顺序：

1. `WOYOU_SOURCES` 指定的路径；
2. 当前工作目录的 `sources.yaml`；
3. 项目根目录的 `sources.yaml`（源码安装）；
4. 包内目录的 `sources.yaml`。

源码安装时，仓库根目录的 `sources.yaml` 会自动生效。wheel 安装时仓库文件不在运行目录，推荐：

```bash
WOYOU_SOURCES=$HOME/woyou-sources.yaml woyou
```

或把 `sources.yaml` 放在启动目录。

常用字段：

| 字段 | 说明 |
|---|---|
| `id` / `name` | 唯一标识、显示名 |
| `type` | `raster` / `raster-dem` / `vector` / `pmtiles` |
| `protocol` | `xyz` / `tms` / `wmts` |
| `url` | XYZ 模板；WMTS 的 KVP 基地址；支持 `{s}`、`{date}` |
| `subdomains` | `{s}` 的子域列表 |
| `wmts` | `layer` / `style` / `tilematrixset` / `format` / `params` |
| `path` | PMTiles 路径；相对数据目录或绝对路径 |
| `layers` | 矢量瓦片/PMTiles 的 MapLibre style 片段 |
| `encoding` | DEM 编码，当前支持 `terrarium` |
| `cache` | 是否允许写入本地缓存 |
| `exportable` | 是否允许离线批量导出 |
| `group` | `annual` 表示年度时间轴图层 |
| `max_zoom` | 最大缩放级别 |

示例：

```yaml
# TMS 源
- id: my-tms
  name: 我的 TMS
  url: "https://example.com/{z}/{x}/{y}.png"
  protocol: tms
  category: base
  max_zoom: 18

# WMTS（天地图示例；key 由你自行申请）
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

# 本地栅格 PMTiles（相对数据目录）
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

> PMTiles 当前只支持 v3。矢量 PMTiles 必须提供 `layers`。`path` 相对数据目录，例如 `data/offline/city.pmtiles` 写 `offline/city.pmtiles`。

### 可选 Key 与服务

#### 高德地图 3D

高德 3D 在页面内配置，不写入服务端：

1. 高德开放平台创建应用；
2. 添加 **Web 端（JS API）** Key；
3. 同时获取安全密钥 `securityJsCode`；
4. 卧游 → 设置 → 高德地图 3D，填入并打开；
5. 如地图空白，检查 Key 类型、安全密钥和域名白名单（本机可加 `localhost` / `127.0.0.1`）。

Key 与安全密钥只保存在浏览器 `localStorage`，不会提交到仓库；设置里的“清除 Key”可删除。高德 3D 是独立全屏地图引擎，不是 MapLibre 图层，主地图的河流/火山等图层不会叠加到高德地图上。

#### Mapillary 街景

```bash
export WOYOU_MAPILLARY_TOKEN=your-token
woyou
```

token 只在服务端使用，不写入前端；设置中的街景来源会出现 Mapillary。没有 token 时默认使用 KartaView。

#### 天地图

按上面的 WMTS 示例写入 `sources.yaml`，把 `tk` 换成你的 key，重启 `woyou`。不要把 key 提交到 Git。

### 缓存与安全配置

- 默认缓存预算 5120 MB；
- 单源上限约为总预算的 1/4，按最久未访问优先裁剪；
- 按日期命名的瓦片缓存会自动清理 3 天前的文件；
- 设置面板可单源清空、全部清空、修改预算、打开目录；
- 服务只监听本机；非回环必须显式 `--allow-lan`；
- 服务会校验 Host、写请求 Origin 与 `Sec-Fetch-Site`，并附带安全响应头；
- 不要在没有额外鉴权的情况下把端口暴露到公网。

---

## 使用指南

### 界面

- **顶部**：搜索、随机传送、单位切换、主题切换、分享、设置；
- **左上角纵向工具栏**：底图、标识、世界奇观、地点天气、离线、测量、自然地理特征、地形、高德 3D、收藏、气温/风场、空气质量、雷达、云图、街景；
- **右侧/底部浮层**：天气卡片、收藏、健康、导出、测量等按需出现；
- **图层面板**：底图选择、多源合成、透明度、自然地理与天气图层开关。

### 底图与标注

- 图层面板切换卫星、街道、地形、浅色底图；
- “标识”控制矢量中文地名；
- 多源合成可在影像上叠加街道/标注并调整透明度；
- 年度影像在底部时间轴切换 2017–2024。

### 自然地理特征

打开左侧“自然地理特征”，可分别开启：

- 河流与流域；
- 火山；
- 湖泊；
- 山峰与山脉；
- 盆地；
- 沙漠；
- 雨林；
- 草原；
- 冻土。

点标记或范围面查看详情。分享链接会带上图层参数，例如 `?lakes=1`、`?basins=1`、`?rainforests=1`、`?permafrost=1`。

### 天气、雷达与环境

- 点击地图或搜索地点，右侧出现天气卡片；
- 天气包含当前、24 小时、7 天；
- 顶部/图层栏开启雷达、云图、气温、风场、空气质量；
- 雷达支持时间帧播放；
- 环境图层使用 12×9 采样网格，不是高分辨率瓦片。

### 街景

- 左侧街景按钮进入街景模式；
- KartaView 默认，无需 key；
- Mapillary 需 token，全景可环视；
- 街景覆盖稀疏，没有照片的位置会提示不可用。

### 收藏、足迹与分享

- 顶栏星标打开收藏与足迹；
- 收藏当前视角，支持搜索、排序、批量删除；
- 导入 GeoJSON 时自动跳过重复项；
- 地图停稳后自动记录足迹；
- 分享按钮把视角、底图、图层、对比、地形等写进 URL；
- 地址栏会随地图移动同步，刷新或分享可恢复。

### 时间轴、对比、测量、随机

- 底部时间轴切换年度无云影像；
- 卷帘对比左右两套底图；
- 测量距离/面积，切换十进制、度分秒、度分；
- 骰子按钮或 `R` 键随机传送，可选仅陆地、城市、任意；
- `Esc` 关闭浮层；街景中 `←` / `→` 翻页。

### 高德 3D

- 设置中填 Key + 安全密钥，或点左侧“高德 3D”；
- 全屏高德视图，支持 3D 俯仰/旋转、楼块、卫星/路网、路况；
- “同步主地图中心”把当前主地图中心转换到 GCJ-02 后定位；
- “返回主地图”或 `Esc` 退出；
- 主地图和已有图层不受影响。

### 离线导出与 PWA

- 左侧下载按钮打开离线导出，范围取当前视野；
- 选择缩放级别和数据源，后台生成标准 MBTiles zip；
- 默认上限 4000 张；Esri/OSM 默认禁止导出，条款允许时可在 `sources.yaml` 设 `exportable: true`；
- PWA 只缓存应用壳，不缓存瓦片；已浏览瓦片由本地缓存保留；
- 用浏览器“安装应用”放到桌面。

---

## 数据、缓存与离线

### 数据目录

见“第一次启动 → 数据目录”。关键文件：

```text
woyou.db               # 设置、收藏、足迹、搜索缓存、源健康
tiles/<source>.mbtiles # 瓦片缓存
offline/*.pmtiles      # 手动放置的离线包
```

### 缓存策略

- 默认总预算 5120 MB；
- 命中缓存直接返回；未命中才请求上游；
- 同一瓦片并发请求合并为一次；
- 地图停稳后预取视野附近瓦片，单次最多 96 张、最高 z16；
- 缓存超预算按最久未访问裁剪，并回收 SQLite 空间；
- 设置面板可查看热瓦片耗时、命中率与上游延迟。

### 离线能力边界

v1.0 支持：

- 已访问瓦片的本地缓存；
- MBTiles 导出 zip；
- PWA 应用壳离线打开；
- 手动配置本地 PMTiles 作为数据源。

v1.0 **不包含**应用内 PMTiles/MBTiles 导入向导；需要手动放到数据目录并写 `sources.yaml`。

---

## 常见问题

### `woyou: command not found`

- 确认虚拟环境已激活：`source .venv/bin/activate`（Windows：`.\.venv\Scripts\Activate.ps1`）；
- 或使用 `python -m woyou`；
- 确认 `pip install .` / `pip install -e .` 成功。

### 浏览器没有自动打开

正常现象，视桌面环境而定。复制终端里的 `http://127.0.0.1:8765` 到浏览器；或使用 `--no-browser` 手动打开。

### 端口被占用

`woyou` 会自动从 `--port` 开始向后找端口。也可以显式指定：

```bash
woyou --port 9000
```

### 数据目录不可写

```bash
woyou --data-dir ~/woyou-data
```

或设置 `WOYOU_DATA_DIR`。不要把数据目录放在只读挂载或需要管理员权限的位置。

### 底图空白或很慢

- 打开状态栏“源可用”查看健康与延迟；
- 某些网络访问 `tile.openstreetmap.org` 不稳定，默认已改用 `tile.openstreetmap.de`；
- 在 `sources.yaml` 中替换不可达源；
- 检查系统代理/防火墙；卧游本身不提供代理服务器。

### 地图能开但瓦片 404/502

- 检查源 URL、`protocol`、`subdomains`；
- WMTS 检查 `layer`、`tilematrixset`、`format`、`params`；
- 重新启动服务；
- 查看终端 WARNING 日志。

### 高德 3D 空白

按顺序检查：

1. Key 是否为 **Web 端（JS API）**；
2. 是否填写 `securityJsCode`；
3. 高德控制台域名白名单是否包含 `localhost` / `127.0.0.1`；
4. 是否能访问 `webapi.amap.com`；
5. 浏览器控制台是否有 Key/权限错误。

高德 3D 与主地图是两个引擎，主地图图层不会出现在高德视图中。

### Mapillary 不出现

确认启动前设置了 `WOYOU_MAPILLARY_TOKEN` 并重启；token 只在服务端读取。

### 页面还是旧版本 / PWA 缓存

- 硬刷新（Ctrl/Cmd+Shift+R）；
- 设置中清理站点数据，或注销 Service Worker；
- 当前缓存版本为 `woyou-shell-v27`。

### 局域网其他设备打不开

```bash
woyou --host 0.0.0.0 --allow-lan
```

然后访问 `http://<本机局域网 IP>:8765`。该模式没有账号鉴权，只应在可信网络使用；同时检查系统防火墙。

### 想清空缓存

设置 → 本地缓存 → 清空全部；或停止服务后删除数据目录下的 `tiles/`。`woyou.db` 保存收藏/足迹，删除前请备份。

---

## 数据源与许可

| 数据源 | 用途 | 许可 / 备注 |
|---|---|---|
| OpenStreetMap | 街道底图 | ODbL；需署名；遵守 tile usage policy |
| Esri World Imagery / Street / Light / Topo | 影像、街道、地形 | Esri 条款；个人非商业、署名；默认禁止批量导出 |
| EOX Sentinel-2 cloudless | 年度无云影像 | CC 授权；需署名；确认对应年份条款 |
| NASA GIBS | 每日真彩云图 | 免费开放；NASA 署名 |
| AWS Terrain Tiles | 3D 地形 / 山体阴影 | Mapzen Terrarium；开放数据；需直连 S3 |
| NASA GIBS ASTER GDEM | 海拔彩色高程 | 公开数据；需署名；经本地代理缓存 |
| Natural Earth 50m rivers | 462 条主要河流线 | 公有领域；需署名 |
| HydroBASINS level 3 | 292 个全球流域面 | 需署名；商业使用核对 HydroSHEDS 条款 |
| OpenFreeMap / OpenMapTiles | 矢量地名与道路标注 | 免费、无 key；© OpenMapTiles © OpenStreetMap |
| Open-Meteo | 天气、地理编码 | 免费、无 key；天气数据 CC BY 4.0 |
| Open-Meteo Air Quality | 空气质量 | 免费、无 key；CAMS 数据 |
| BigDataCloud | 中文逆地理编码 | 免费客户端接口，无需 key |
| Photon | 地理编码兜底 | OSM 数据；遵守使用政策 |
| RainViewer | 雷达回波 | 免费公共 API；瓦片支持 CORS |
| KartaView | 街景照片 | 免费读取 API，无需 key；覆盖稀疏 |
| Mapillary（可选） | 街景照片 | 需 access token；全景可环视 |
| 求闻百科 | 城市摘要、图片 | CC BY-SA；官方 MediaWiki API；链接回条目 |
| 百度百科 | 人口/面积/行政区等事实补充 | 内容版权百度；公开接口，可能限流或变更 |
| Wikidata / Commons | 兜底事实与图片 | CC0 / 各图片许可；链接回 Commons |
| Natural Earth | 陆地/城市随机数据 | 公有领域；110m 简化数据 |
| 世界奇观清单 | 151 条奇观坐标与简介 | 本机数据 + 编辑增补；近似值 |
| 世界主要火山清单 | 93 座火山坐标与简介 | 编辑整理；参考 Smithsonian GVP / USGS；近似值 |
| 全球主要湖泊清单 | 54 个湖泊坐标与简介 | 编辑整理；参考公开地理资料；近似值 |
| 全球主要山峰与山脉清单 | 111 条坐标与简介 | 编辑整理；参考公开地理资料；近似值 |
| 世界主要盆地清单 | 28 个盆地范围与简介 | 编辑整理；边界为简化示意 |
| 世界主要沙漠清单 | 34 个沙漠范围与简介 | 编辑整理；边界为简化示意 |
| 世界主要雨林清单 | 13 个雨林范围与简介 | 编辑整理；边界为简化示意 |
| 世界主要草原清单 | 18 个草原范围与简介 | 编辑整理；边界为简化示意 |
| 世界主要冻土清单 | 8 个冻土范围与简介 | 编辑整理；边界为简化示意 |
| 高德地图 JS API（可选） | 3D 底图、楼块、卫星、路况 | 需 Web 端 Key + 安全密钥；受高德服务条款约束 |

> **CARTO** 自 2026 年起要求栅格瓦片携带 API Key，未配置时返回 “API KEY REQUIRED” 占位图，因此默认源已移除。若你有 key，可在 `sources.yaml` 加回，并在 URL 后追加 `?api_key=你的key`。

> **Esri / OSM**：默认只做本机显示缓存，且默认禁止离线批量导出。其条款对缓存、批量下载与再分发有限制；如需关闭缓存，在对应条目设置 `cache: false`。

> `tile.openstreetmap.org` 在部分网络下不可达，默认改用 `tile.openstreetmap.de`。中国区域如需合规底图，建议自行申请天地图 key。

---

## 技术方案

```text
浏览器（http://127.0.0.1:8765）
  Jinja2 + 原生 ES Module + MapLibre GL JS
  ├─ 地图 / 图层 / 天气 / 地形 / 测量 / 收藏 / 街景
  ├─ 可选高德 JS API 2.0（独立全屏 3D 视图）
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

| 层 | 选型 |
|---|---|
| Web 框架 | FastAPI + Uvicorn |
| 页面 | Jinja2 + 原生 ES Module（无 Node 构建） |
| 地图 | MapLibre GL JS 4.7.1（本地 vendored） |
| 标注 | OpenFreeMap 矢量瓦片（OpenMapTiles schema） |
| 地形 | MapLibre terrain + AWS Terrarium DEM |
| 街景全景 | Pannellum 2.5.6（本地 vendored） |
| 叠加绘制 | Canvas 2D（热力图、风场粒子） |
| HTTP | httpx（连接池、超时、重试） |
| 缓存 | MBTiles（SQLite，WAL，全局预算） |
| 数据库 | sqlite3 标准库 |
| 配置 | pydantic-settings + PyYAML |
| 测试 | pytest + MockTransport + jsdom + Playwright |
| CI | GitHub Actions（Python/Node 矩阵、ruff、打包、浏览器） |

**瓦片请求**：只接受配置里的 source id，不接受任意 URL；命中 MBTiles 直接返回；未命中的同一瓦片并发请求合并为一次上游抓取，按协议拼 URL、校验后写入缓存；失败返回 502 并记录健康状态。地图停稳后，前端请求 `/api/v1/prefetch` 预热视野附近瓦片。

**常用接口**：

| 接口 | 说明 |
|---|---|
| `/healthz` | 健康检查与版本 |
| `/api/v1/config` | 数据源、默认视角、前端配置 |
| `/api/v1/search?q=杭州` | 地点搜索 |
| `/api/v1/weather?lat=&lon=` | 天气 |
| `/api/v1/place?lat=&lon=` | 地点/城市信息 |
| `/tiles/<source>/<z>/<x>/<y>` | 瓦片 |
| `/api/v1/export` | 离线导出任务 |

### 项目结构

```text
woyou/
  __main__.py            # CLI：启动服务 + 打开浏览器
  app.py                 # FastAPI 生命周期、路由、PWA
  config.py              # 环境变量与数据目录
  sources.py             # 数据源模型、YAML、协议 URL
  db.py                  # SQLite：设置/搜索/健康/收藏/足迹
  api/                   # bookmarks/cache/export/prefetch
  tiles/                 # 代理、MBTiles、PMTiles、缓存
  templates/index.html
  static/js/             # app/map/areas/amap/...（无构建链）
  static/css/style.css
  static/data/           # wonders/rivers/volcanoes/lakes/... JSON
  static/vendor/         # MapLibre / Pannellum
  static/sw.js
  static/manifest.webmanifest
sources.yaml             # 数据源覆写层
tests/                   # pytest + jsdom + Playwright
package.json             # 仅前端测试/ lint 工具链
pyproject.toml
CHANGELOG.md
README.md
data/                    # 运行时生成，gitignore
```

---

## 开发、测试与构建

### 开发环境

```bash
python -m pip install -e ".[dev]"
npm ci
pre-commit install
```

运行：

```bash
woyou --reload
```

### 测试

```bash
make test          # pytest + npm test
make lint          # ruff + ESLint + Prettier
make build         # python -m build
```

单独运行：

```bash
pytest -q
npm test
npm run lint
npm run format:check
```

真浏览器冒烟：

```bash
npx playwright install chromium
WOYOU_PYTHON=proj_env/bin/python npm run test:e2e
```

当前基线：

- **75 个 pytest**；
- jsdom 交互回归覆盖图层、自然地理、高德 3D、收藏、预取、时间轴、测量、导出等；
- 3 项 Playwright 冒烟；
- CI：Python 3.11–3.13、Node 20/22、wheel 构建 + `twine check`、Playwright。

### 构建发行包

```bash
python -m pip install build
python -m build
python -m twine check dist/*
```

---

## 升级、卸载与版本

### 升级

源码安装：

```bash
cd woyou
git pull
source .venv/bin/activate
pip install -e .
```

wheel 安装：下载新 wheel 后重新 `pip install <新 wheel>`。

便携包升级：下载新的 Windows zip / exe 或 Linux tar.gz，解压覆盖程序即可；数据目录、收藏和缓存默认保留。

### 卸载

```bash
pip uninstall woyou
```

数据目录不会自动删除；如确认不需要：

```bash
rm -rf ~/.local/share/woyou
# 或你通过 --data-dir 指定的目录
```

### 版本

- 当前版本：**v1.0.0 / v1.0**（2026-12-12）；
- 版本唯一来源：`woyou/__init__.py`；
- 前端模块缓存参数：`?v=1.0.0`；
- Service Worker：`woyou-shell-v27`；
- 1.x 保持 URL、配置和本地数据目录兼容；破坏性变更进入 2.0。

---

## 边界与合规

- **个人使用**：默认只监听 `127.0.0.1`，不部署公网、不做多用户、不提供托管服务；`--allow-lan` 需显式开启，且无账号鉴权。
- **本机接口防护**：校验 Host 与写请求 Origin/`Sec-Fetch-Site`，附带安全响应头，降低 DNS rebinding 与跨站写入风险。
- **数据条款**：保留署名；不批量下载、不再分发瓦片；禁止缓存/导出的源只做透传或禁用。
- **中国区域**：如需合规底图，建议接入天地图；使用前确认测绘与地图审核要求。
- **用途限制**：仅供地理观察与学习，不作为测绘、导航、灾害监测或决策依据。
- **不含 Google 瓦片**：不实现任何绕过条款的抓取。
- **高德 3D**：Key/安全密钥只存浏览器；高德数据与审图要求遵循高德条款；不要把 Key 提交到 Git 或公开日志。

自然地理数据说明：

- 世界奇观为 150 个代表坐标，不是精确边界/入口；国际空间站无固定坐标未绘制；
- 河流线为 50m 全球概化数据，不是航道/边界；流域面为 HydroBASINS 3 级简化数据；
- 火山、湖泊、山峰/山脉为编辑整理的代表性条目，坐标、海拔、面积为近似值；
- 盆地、沙漠、雨林、草原、冻土为简化示意范围，不是精确的地质、流域、生态区或冻土分类边界；
- 高德 3D 是独立视图，不叠加卧游图层，使用 GCJ-02 坐标。

---

## 文档与许可

- [CHANGELOG.md](CHANGELOG.md) — 按版本汇总的变更；
- `document.md` — 本地开发记录，已从 Git 移除，不随仓库分发；
- `plan.md` — 本地开发计划，已从 Git 移除，不随仓库分发；
- [LICENSE](LICENSE) — MIT。

代码以 MIT 许可发布；影像、地图、天气、街景、百科与自然地理数据遵循各自来源的许可，详见“数据源与许可”。

---

## 致谢

感谢 MapLibre、OpenStreetMap、OpenFreeMap、Open-Meteo、NASA GIBS、EOX、Esri、Natural Earth、HydroSHEDS、RainViewer、KartaView、Mapillary、Pannellum、FastAPI，以及所有开放地理数据的贡献者。

> 不出户，游天下。
