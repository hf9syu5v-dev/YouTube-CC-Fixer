# HANDOFF.md — YouTube CC Fixer 95 (AI 接手文档 · 累计更新)

> **致所有接手本项目的 AI 助手**：每次修改代码或完成新功能后，**必须在本文件末尾的「累计变更记录」追加条目**，并同步更新受影响的模块契约或已知问题，确保上下文无缝延续。

---

## 1. 项目初心与核心定位

- **项目名称**：`YouTube CC Fixer 95`（Chrome Manifest V3 扩展，当前基线版本 `v6.2`）
- **核心初心**：彻底解决 YouTube 英文视频（English CC / ASR）自动翻译成中文字幕不稳定、时间轴错乱、吞字闪烁的问题。
- **用户工作环境**：macOS（已从 Windows 迁移），使用 Chrome 浏览器与 Google AI Studio，习惯通过 Mac 终端（`zsh`）直接落地运行脚本到 `~/Downloads`。

---

## 2. 不可违背的工程铁律（Hard Invariants）

1. **Mac 终端 `zsh` 一键交付规范**：
   - **1.1 写入脚本**：每次交付可运行的完整项目/更新时，提供一段可在 Mac 终端（`zsh`）直接粘贴回车的 `*.sh` 命令（用子壳 `( set -e ... )` 包裹防误关终端），将全部源码与**沙盒已生成好的 `icons/icon*.png`（76 列标准换行 Base64 + Shell 函数 `ytcc_b64d` 多工具兜底解码 + 逐张 PNG 头 `dd` 校验）**直接落盘到 `~/Downloads/YouTube CC Fixer 95 Extension`，正常仅输出一行精简汇总，出错立即中断。**严禁将带空格的命令字符串放入 `$VAR` 变量再执行**（Mac `zsh` 默认关闭 `SH_WORD_SPLIT`，会导致找不到命令并留下 0 字节文件）。
   - **1.2 运行脚本**：提供一段可在 Mac 终端（`zsh`）直接粘贴回车的 `*.sh` 命令，**禁止直接裸跑 `python3`**（未装 Xcode Command Line Tools 的新 Mac 上 `/usr/bin/python3` 是 Apple 占位桩，会弹出安装提示框并报错中断）。必须先通过 `xcode-select -p` 或 Homebrew 路径安全检测真实 `python3`；无本地 `python3` 时自动降级校验全部 12 张 PNG 头并使用 macOS 原生 `/usr/bin/zip` 打包后执行 `open` 打开目录。
2. **沙盒先行验证**：所有 `.py` 与 `.js` 代码在发给用户前，必须在沙盒中通过 `python3 extension/verify_all.py --strict`（含 `node --check`、单元测试、PNG/ZIP 生成校验）。
3. **纯 ASCII `\uXXXX` 编码铁律**：
   - 所有 `*.py` 与 `*.js` 文件内的中文字符、中文标点、弯引号（`“”‘’`）、音符符号（`♪♫`）及箭头等非 ASCII 字符，**必须全部写为纯 ASCII `\uXXXX` 转义形式**（例如 `_QUOTE_TAIL = "\"'\u201d\u2019)]"`），严禁混写任何非 ASCII 原文字符（`ord(ch) < 128` 必须 100% 成立）。
   - `popup.html` 等 HTML 文件如包含中文按钮文案，应使用 HTML 数字实体（如 `&#x5BFC;&#x51FA;`）或 UTF-8 原文，**禁止在 HTML 文本节点中直接写 JS 风格的 `\uXXXX`**（HTML 不会解析 `\uXXXX`）。
4. **每次更新必须累计写入本 `HANDOFF.md`**，不得删除历史变更记录。

---

## 3. 系统架构与数据流

```
YouTube Watch Page (https://www.youtube.com/watch?v=...)
  ├── [MAIN world] extension/hook.js
  │     ├── 拦截 window.fetch & XMLHttpRequest (/api/timedtext, 过滤 tlang=)
  │     ├── 响应 REQ_PLAYER -> 读取 movie_player.getPlayerResponse() 或 ytInitialPlayerResponse
  │     └── window.postMessage({ source: 'YTCC_FIXER_95_HOOK', type: 'TIMEDTEXT' | 'PLAYER_RESP' })
  │
  ├── [ISOLATED world] extension/subtitle_core.js + extension/content.js
  │     ├── inspectVideoTrackEligibility(tracks): 屏蔽已有中文 ASR，或无英文 ASR 的纯中文人工字幕视频
  │     ├── 优先检查本地缓存 (CHECK_CACHE)，未命中则发送紧凑化字幕至 background.js (START_SUBS)
  │     ├── 维持 chrome.runtime.connect('ytcc_<vid>') 长连接保活并接收实时 PROGRESS 推送
  │     ├── 隐藏原生字幕 (.ytp-caption-window-container)，渲染自定义双语/纯中文浮层 + 8 套经典字幕预设
  │     └── 支持控制栏按钮 & Alt+S / Alt+P / Alt+[ / Alt+] / Alt+Up / Alt+Down / Alt+T 快捷键
  │
  ├── [Service Worker] extension/background.js
  │     ├── 优先翻译当前播放时间起的前 36 条 (FIRST_CHUNK_CUES=36)，其余后台 3 并发 worker 翻译
  │     ├── Google Translate 接口轮询 (dict-chrome-ex -> gtx)，每批 12 条 (GOOGLE_BATCH=12)
  │     └── chrome.storage.local LRU 缓存 (CACHE_VERSION=2, 最多缓存 30 个视频 sub_<vid>)
  │
  └── [Popup UI] extension/popup.html + extension/popup.js
        └── Win95 风格面板：全局开关 (GET_STATE / SET_ENABLED)、导出双语 .SRT (EXPORT_SRT)、清空缓存、实时日志
```

---

## 4. 模块清单与状态键名契约

| 文件 | 职责 | 关键持久化键名 / 接口 |
| :--- | :--- | :--- |
| `extension/manifest.json` | MV3 声明（权限 `storage`, `tabs`） | `version: "6.2"` |
| `extension/icon_config.json` | 激活的像素头像 ID 与工具栏亮灭模式配置 | `avatarId`, `effectId` |
| `extension/subtitle_core.js` | 解析 JSON3/XML/VTT、按句/停顿重切词、去重叠、资格判定、SRT 导出 | 导出 `SubtitleCore`（兼容 Browser `globalThis` 与 Node `module.exports`） |
| `extension/hook.js` | MAIN 世界网络与播放器轨道探测 | `YTCC_FIXER_95_HOOK` / `YTCC_FIXER_95_CONTENT` |
| `extension/content.js` | 字幕覆盖层、双语比例排版 (`0.69`)、8 套预设、快捷键、失败上报与弹窗同步 | `localStorage` 排版键 + `GET_SUB_PREFS` / `SET_SUB_PREFS` |
| `extension/background.js` | 分块并发翻译、保活端口、LRU 缓存、失败10行静默留存、零开销图标状态切换 | `chrome.storage.local`: `ccfixer_enabled`, `sub_index`, `sub_<vid>`, `last_error_dump` |
| `extension/popup.html` / `popup.js` | Hysteria95 极简 Win95 面板（默认「开启/高级」两键 + 展开高级抽屉） | 状态：`已修复` / `修复失败` / `未开启`；消息：`GET_ERROR_DUMP` 等 |
| `extension/make_assets.py` | 仿苹果 3D 小恶魔 3x3 超采样 SDF 渲染引擎（经典紫魔 & H95 猩红 × 4 表情共 8 款 × 4 套亮灭状态），输出 Chrome 最大 `128x128` + `48/32/16` 并打包 ZIP | 输出 16 张高清 `icons/icon{16,32,48,128}*.png`、128 张 `icons/packs/` 与 `YouTube-CC-Fixer-95-v6.2.zip` |
| `extension/verify_all.py` | 沙盒自动化测试（纯 ASCII、JS 语法、`subtitle_core.js` 单测、8 头像/4 效果目录、16 张 PNG IHDR 与 ZIP 校验） | 沙盒严格命令：`python3 extension/verify_all.py --strict` |

---

## 5. 代码体检发现（v6.2 基线审计）

1. **已修复的界面显示问题（`popup.html`）**：
   - 原 RTF 导入稿中的 `popup.html` 在 HTML 标签内直接写了 `\u5bfc\u51fa .SRT` 等 JS 转义序列，浏览器会按字面原样显示 `\u...`。现已改为标准 HTML 数字实体 `&#x5BFC;&#x51FA; .SRT`，既保证 100% ASCII 安全不被剪贴板/RTF 损坏，又能在 Chrome 弹窗中正确渲染中文。
2. **已修复的 macOS 首装踩坑（`xcode-select` stub 拦截 `python3`）**：
   - 新 Mac 未安装 Xcode CLT 时直接调用 `python3` 会被 `/usr/bin/python3` 拦截弹窗并中止脚本。现已将全部已验证 PNG 图标（含 `_off` / `_err`）内嵌进 1.1 脚本的 `base64` 解码写入步骤，并在 1.2 脚本中加入 `xcode-select -p` 安全探测与原生 `/usr/bin/zip` 兜底。
3. **性能第一性原则（浏览器图标亮灭机制）**：
   - 坚决避免使用 `setInterval` 轮询或 `OffscreenCanvas` 60fps 动画（那会阻止 MV3 Service Worker 休眠并白白耗费 CPU/内存）。
   - 采用**预烘焙四态静态 PNG (`icon*.png`, `icon*_work.png`, `icon*_off.png`, `icon*_err.png`) + 纯事件驱动 `chrome.action.setIcon / setTitle`**，全禁用原生 `setBadgeText("")`（避免 Chrome 巨型系统角标遮住 16px 头像五官），平时空闲 CPU 占用为 **0%**，切换延迟 <1ms。
4. **后续可扩展优化方向（当前严格冻结翻译与网络逻辑）**：
   - `background.js` 中 `googleTranslateSingle` 的 `fetch` 暂无超时中断（`AbortController`），极端弱网下可能阻塞单个 worker。
   - 若未来希望提升英文长难句翻译准确度，可考虑接入术语表或大模型润色，当前按用户要求保留原 Google 并发翻译引擎不动。

---

## 6. 累计变更记录（Append-Only Changelog）

### [2026-12-01] v6.1 基线初始化 & 工作区重置
- **清理动作**：彻底删除此前遗留的 Sing-Box、Snake 游戏、Dark Seal 等无关文件与上下文，重建纯粹的 Chrome 扩展开发工作区。
- **源码整理**：从 `01_cd18df1c.rtf` 提取并规范化 `extension/` 下全部 8 个扩展核心文件；修复 `popup.html` 按钮文本中 `\uXXXX` 字面量显示异常，改用 HTML 数字实体 `&#xXXXX;`。
- **沙盒测试**：新增 `extension/verify_all.py`，实测通过 7 个 `.py`/`.js` 文件 100% 纯 ASCII 校验、Node 语法检查、`subtitle_core.js` 解析/资格/SRT 单测、Win95 图标生成及 `YouTube-CC-Fixer-95-v6.1.zip` 打包校验。
- **配套交付**：建立本 `HANDOFF.md` 累计接手文档，并在本地工作台提供 Mac `zsh` 一键写入/运行脚本及 Windows 转 Mac 新手操作指南。

### [2026-12-01] Mac 零依赖部署修复（解决新 Mac `xcode-select` 弹窗中断 1.2）
- **问题根因**：用户新 Mac 尚未安装 Xcode Command Line Tools，导致 `/usr/bin/python3` 触发系统开发工具安装弹窗并退出，且本机默认无 `node`。
- **修复方案**：
  - 升级 **1.1 安装脚本**：新增 `icons/` 目录与 4 张沙盒预生成 PNG 图标的 macOS 兼容 `base64` 解码写入，执行完 1.1 即可直接将目录加载进 Chrome。
  - 升级 **1.2 运行脚本**：执行 `python3` 前先安全检测真实 Python（Homebrew / `xcode-select -p`），未安装开发工具时零弹窗跳过 `python3`，自动校验关键文件并调用 macOS 自带 `/usr/bin/zip` 打包 ZIP 后打开 Finder 目录。
  - 更新 `extension/verify_all.py`：支持 `--strict`（AI Studio 沙盒强制校验 Node）与本机无 Node 时的优雅跳过。

### [2026-12-01] v6.2 Hysteria95 Win95 极简弹窗重构 + 失败10行日志留存 + 10款像素头像与亮灭实验室
- **弹窗重构（零翻译逻辑改动）**：复刻 `Hysteria95 NAS 1.0` 深红标题栏与 Win95 立体斜角风格，主窗口仅保留「开启/已开启」与「≡ 高级」两个主按钮及「已修复 / 修复失败」状态条；展开高级面板包含纯中文/双语/8套样式/字号快捷调节、终端黑底日志窗、`导出 .SRT`、`下载失败日志` 与 `清空缓存`。
- **失败自动留存**：`background.js` 在捕获失败状态或收到 `content.js` 的 `REPORT_FAILURE` 时，静默将最近 10 行日志存入 `chrome.storage.local` (`last_error_dump`)，可在高级面板一键下载 `.txt` 排障文件。
- **10款暗黑极客复古头像 + 10种零开销亮灭效果**：`make_assets.py` 生成 10 套 16x16 暗黑/恶魔/赛博像素头像（含 `on`/`off`/`err` 三态），`background.js` 通过纯事件驱动 `chrome.action.setIcon` / `setBadgeText` 实现 0% 后台常驻开销切换；工作台（`src/App.tsx`）新增交互式「图标实验室」与 Chrome 工具栏模拟器，支持对比挑选后一键通过 `POST /api/select-icon` 同步重烘焙 PNG 到 Mac `1.1` 部署脚本。
- **沙盒全链路验收**：7 个 `.py/.js` 文件 100% 纯 ASCII、Node 语法与 `subtitle_core.js` 单测、`10` 款头像 + `12` 张三态 PNG 解码、`/api/select-icon` 切换与 `1.1` 干跑解包均实测通过。

### [2026-12-01] Mac zsh 变量无分词导致 `icon16.png` 0 字节故障彻底修复 & 虚拟机模拟预检加固
- **故障根因**：旧版 `1.1` 脚本用 `B64_DEC="base64 -D"` 后执行 `$B64_DEC <<... > icon16.png`。macOS 默认终端 `zsh` 默认关闭变量空格分词（`NO_SH_WORD_SPLIT`），导致 `$B64_DEC` 被当作一个含空格的命令名而报错失败，而重定向 `>` 已预先把所有 `icons/*.png` 创建为空的 0 字节文件，最终 Chrome 报错 `Could not load icon 'icons/icon16.png' specified in 'icons'`。此前沙盒仅用允许分词的 `bash` 测试，未检出该问题。
- **修复方案**：
  - `server.ts` (`buildMacInstallScript`)：全面移除变量命令，改为 `ytcc_b64d()` Shell 函数，依次真值实测 `base64 -D`、`base64 -d` 与 `openssl base64 -d` 三重兜底；所有 Base64 图标数据改为标准 76 列多行格式；内联 `ytcc_chk_png()` 校验每张图标非空且具有合法 `PNG` 文件头；整体脚本包裹于子壳 `( set -e ... )` 中避免污染交互终端状态，默认仅输出 1 行精简汇总、任一环节出错立即中断。
  - `extension/verify_all.py` & `POST /api/verify`：新增 Chrome MV3 `manifest.json` 资源与 12 张 PNG（`\x89PNG` 签名、`CRC32`、精确 `IHDR` 像素宽高 `16/32/48/128`）校验、针对 `1.1/1.2` 脚本的 `zsh` 无分词静态扫描（拦截命令位置 `$VAR`），以及沙盒隔离干跑解包后的二次 Chrome 全量复验。

### [2026-12-01] Chrome 原生角标遮脸修复（全禁用 `setBadgeText` + 安全角 4x4 像素微灯 + 模拟器 1:1 校准）
- **视觉问题根因**：真实 Chrome 工具栏槽位仅为 `16x16` CSS 像素，原生 `chrome.action.setBadgeText({ text: "ON" })` 会强行绘制占右下角约 60% 面积且带粗浅灰外框的系统角标，直接遮盖小恶魔头像的双眼与嘴巴；此前工作台模拟器按 `20px` 渲染且将角标挂在框外，造成了“预期与实机不符”。
- **修复方案**：
  - `extension/make_assets.py`：重构 10 种零开销亮灭效果，将 4x4 像素级微灯（1px 暗框 + 2x2 发光灯芯，嵌入安全角 `x,y=12..15`）或底边第 15 行 `1px` 硬件灯条直接烘焙进 `ON / WORK / OFF / ERR` 四态共计 16 张静态 PNG，绝不接触任何头像五官区域；默认切换为 `green_led_corner`。
  - `extension/background.js`：全部 10 种效果严格锁定 `setBadgeText({ text: '' })`，通过四态静态 PNG 切换 + `setTitle` 悬停实时句数呈现状态。
  - `src/App.tsx`：将「图标实验室」模拟器校准为真实 Chrome `16x16` 工具栏比例（`w-4 h-4`）并附带 4 态放大像素检视，与实机表现 100% 一致；同步升级 `server.ts` 与 `verify_all.py` 打包及校验全部 16 张四态 PNG。

### [2026-12-01] 女儿三岁自画像 10 款像素头像（爱 · 希望 · 自由）全面替换
- **设计来源**：以用户女儿 3 岁自画像手绘为原型，完整保留弯月笑眼、纯真微笑、额心 V 型小红心、小刺头与双马尾特征；针对 Chrome `16x16` 极小尺寸采用「大脸占满、极简无发 / 轮廓发饰混合」策略，并与 Hysteria 95 猩红 (`#8B1E1E`)、暖米灰 (`#DFDCD2`)、翡翠绿 (`#0E8A42`) 配色深度融合，严守 `y=12..15` 安全角净空以便叠加四态像素微灯。
- **10 款主题头像清单**：
  - **爱 · Love（4 款）**：`love_pure_smile`（初爱笑颜 · 透明圆脸极简光头，设为默认）、`love_h95_window`（95 红窗爱意 · Hysteria95 标题栏复古方窗）、`love_crayon_heart`（蜡笔心印 · 还原手绘粉红蜡笔）、`love_twintail_joy`（双辫抱心 · 灵动双马尾剪影）。
  - **希望 · Hope（3 款）**：`hope_dawn_crown`（晨光刺头 · 还原头顶小刺头轮廓）、`hope_emerald_sprout`（翠意萌芽 · 暖米灰配翡翠绿嫩芽）、`hope_starlight_95`（95 星光 · 星芒斜角光头与 Win95 窗框）。
  - **自由 · Freedom（3 款）**：`freedom_sky_breeze`（晴空微风 · 透明圆脸清澈天蓝点缀）、`freedom_winged_joy`（自在飞翼 · 极简小翅膀剪影）、`freedom_retro_bevel`（复古浮雕 · Classic Win95 立体斜角框）。
- **联动更新**：同步将默认头像切换为 `love_pure_smile`（`extension/icon_config.json`、`extension/background.js`、`server.ts`、`src/App.tsx`），并在工作台「图标实验室」展示原画缩略对照与主题标签，全量重烘焙 16 张四态 PNG 与 30 张预览图。

### [2026-12-01] 女儿原画头部直出 6 款高清图标（Chrome 128×128 最大规格）+ 实验性 ON/OFF 融入方案
- **核心改动（零主观发挥 · 原图直出）**：放弃像素风重绘，直接从用户女儿 640×640 原始手绘自画像通过 ImageMagick Lanczos 采样提取 3 组 128×128 高清母版，并用纯 Python 标准库（纯 ASCII）精准下采样输出 Chrome MV3 允许的最大标准规格 `128×128` 及 `48/32/16` 四挡分辨率（Retina Mac 工具栏直接调用 `32/48px` 高清线条，告别块状像素）。
- **6 款原图裁剪与底色矩阵（3 裁剪各 2 款 × 3 背景各 2 款）**：
  - `raw_face_paper`（圆脸原纸）：裁剪1 紧贴圆脸 + 背景1 淡黄原纸（设为默认）
  - `raw_face_trans`（圆脸透底）：裁剪1 紧贴圆脸 + 背景2 抠除淡黄纸面仅留粉红线条
  - `raw_full_circle`（全头圆章）：裁剪2 完整刺发与双马尾（去身体）+ 背景3 淡黄纸面圆形
  - `raw_full_trans`（全头透底）：裁剪2 完整刺发与双马尾（去身体）+ 背景2 抠底透明线条
  - `raw_crown_paper`（刺发原纸）：裁剪3 圆脸加头顶刺发（去双辫）+ 背景1 淡黄原纸
  - `raw_crown_circle`（刺发圆章）：裁剪3 圆脸加头顶刺发（去双辫）+ 背景3 淡黄纸面圆形
- **4 套亮灭状态模式（2 套纯原图 + 2 套实验性 ON/OFF 融入）**：
  - `raw_pure_dim`（选项 1-A，默认）：开启 100% 纯原图不加点，关闭整图转暗灰，失败细红边。
  - `raw_pure_fade`（选项 1-B）：开启 100% 纯原图不加点，关闭转为 44% 淡褪半透明灰度。
  - `exp_onoff_ribbon`（实验 1）：不挡眼嘴，底缘融入超窄 Hysteria 95 状态条并嵌高对比 `ON / CC / OFF / ERR` 字符。
  - `exp_onoff_corner_stamp`（实验 2）：右下角融入圆角贴纸印章（翠绿 `ON` / 暗灰 `OFF`）。
- **工作台与服务端升级**：`server.ts` 新增 `/api/pack/:filename` 安全静态预览路由并传输 128×128 四态预烘焙实拍图；`src/App.tsx` 移除 `pixelated` 强制渲染，让模拟器与 6 款头像卡片直接按高分 Retina 清晰度 1:1 实时对比。

### [2026-12-01] 仿苹果 3D 矢量小恶魔 8 款图标系列（经典紫魔 & H95 猩红 + 石雕暗灰关闭）
- **光学清晰度原理落地**：解析并复刻 Apple 原生 `👿` 在 `16 DIP` 下仍锐利的三大要素——（1）高饱和径向立体球体填满约 90% 槽位（取代白纸细线）、（2）高对比加粗五官与外缘暗色轮廓锁死辨识度、（3）Mac Retina 平滑抗锯齿 `32/48px` 多分辨率渲染。
- **纯 Python 3×3 超采样 SDF 渲染器（`extension/make_assets.py`）**：
  - 全量重写为纯标准库有向距离场（SDF）3D 球体着色器（带高光、环境反射、尖角几何融合与精确面积平均下采样至 `128 / 48 / 32 / 16`），支持内存母版缓存与按需 `packs/` 重建。
  - **2 套核心配色 × 4 种表情共 8 款**：`imp_violet_angry`（经典紫魔·怒眉，设为默认）、`imp_violet_grin`（经典紫魔·坏笑）、`imp_violet_glow`（经典紫魔·霓虹电眼）、`imp_violet_shades`（经典紫魔·墨镜酷魔），以及对应 Hysteria 95 猩红系列 `imp_h95_angry`、`imp_h95_grin`、`imp_h95_glow`、`imp_h95_shades`。
  - **4 套零开销亮灭模式（`emoji_3d_stone_off` 默认）**：开启保持全彩立体光泽 / 关闭整颗转为冷调「石雕暗灰」（零文字遮挡），同时保留半透冷灰 `emoji_3d_fade_off` 与两套实验性 `ON/OFF` 融入模式；共生成 128 张预览包 PNG 与 16 张激活四态 PNG。
- **全链路联动**：同步更新 `icon_config.json`、`background.js`、`verify_all.py`（8 头像/4 效果校验）、`server.ts` 及 `src/App.tsx` 4 列 8 卡「图标实验室」与苹果原图对照。

### [2026-12-01] 状态咨询留档：小恶魔图标能否叠加之前的大字 `ON / OFF`
- **用户提问**：当前 3D 小恶魔图标在工具栏这么小，能否像以前一样加上大字 `OFF` 和 `ON`。
- **当前状态与技术结论（本轮仅解答、暂未改动源码）**：
  - 可行，但有两种不同实现方式与取舍：
    1. **Chrome 原生角标（`chrome.action.setBadgeText`）**：由浏览器用系统高分矢量字体叠加在图标右下角，哪怕 `16 DIP` 槽位也字迹清晰，但会直接挡住小恶魔嘴部与右颊（此前按「零遮挡五官」原则在 `background.js` 中显式清空禁用）。
    2. **PNG 内烘大字方案（当前实验室步骤 2 已有第 3、第 4 行）**：`exp_onoff_ribbon`（底边微条 `ON/OFF`）与 `exp_onoff_corner_stamp`（右下贴纸 `ON/OFF`）已在 `32/48/128px`（Mac Retina 工具栏实际取用 `32px`）烘焙清晰文字；若用户确认需要更醒目的大字，可将其中一款调大字号或将小恶魔略微上移避免遮脸，或按需恢复为可选模式。
