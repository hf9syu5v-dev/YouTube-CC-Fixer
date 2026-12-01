# HANDOFF.md — YouTube CC Fixer 95 (AI 接手文档 · 累计更新)

> **致所有接手本项目的 AI 助手**：每次修改代码或完成新功能后，**必须在本文件末尾的「累计变更记录」追加条目**，并同步更新受影响的模块契约或已知问题，确保上下文无缝延续。

---

## 1. 项目初心与核心定位

- **项目名称**：`YouTube CC Fixer 95`（Chrome Manifest V3 扩展，当前基线版本 `v6.1`）
- **核心初心**：彻底解决 YouTube 英文视频（English CC / ASR）自动翻译成中文字幕不稳定、时间轴错乱、吞字闪烁的问题。
- **用户工作环境**：macOS（已从 Windows 迁移），使用 Chrome 浏览器与 Google AI Studio，习惯通过 Mac 终端（`zsh`）直接落地运行脚本到 `~/Downloads`。

---

## 2. 不可违背的工程铁律（Hard Invariants）

1. **Mac 终端 `zsh` 一键交付规范**：
   - **1.1 写入脚本**：每次交付可运行的完整项目/更新时，提供一段可在 Mac 终端（`zsh`）直接粘贴回车的 `*.sh` 命令，将全部源码与**沙盒已生成好的 `icons/icon*.png`（通过 macOS 原生 `base64` 解码写入）**直接落盘到 `~/Downloads/YouTube CC Fixer 95 Extension`，保证写入后无需本地 Python 即可直接加载进 Chrome。
   - **1.2 运行脚本**：提供一段可在 Mac 终端（`zsh`）直接粘贴回车的 `*.sh` 命令，**禁止直接裸跑 `python3`**（未装 Xcode Command Line Tools 的新 Mac 上 `/usr/bin/python3` 是 Apple 占位桩，会弹出安装提示框并报错中断）。必须先通过 `xcode-select -p` 或 Homebrew 路径安全检测真实 `python3`；无本地 `python3` 时自动降级使用 macOS 原生 `/usr/bin/zip` 完成校验与打包，并执行 `open` 打开目录。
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
| `extension/manifest.json` | MV3 声明（权限 `storage`, `tabs`） | `version: "6.1"` |
| `extension/subtitle_core.js` | 解析 JSON3/XML/VTT、按句/停顿重切词、去重叠、资格判定、SRT 导出 | 导出 `SubtitleCore`（兼容 Browser `globalThis` 与 Node `module.exports`） |
| `extension/hook.js` | MAIN 世界网络与播放器轨道探测 | `YTCC_FIXER_95_HOOK` / `YTCC_FIXER_95_CONTENT` |
| `extension/content.js` | 字幕覆盖层、双语比例排版 (`0.69`)、8 套预设、快捷键 | `localStorage`: `py_sub_pure_zh`, `py_sub_ratio_scale`, `py_sub_bottom_offset`, `py_sub_preset_idx` |
| `extension/background.js` | 分块并发翻译、保活端口、LRU 缓存、日志流 | `chrome.storage.local`: `ccfixer_enabled`, `sub_index`, `sub_<vid>` |
| `extension/popup.html` / `popup.js` | Win95 弹窗界面与实时日志 | 消息：`PING`, `CHECK_CACHE`, `START_SUBS`, `GET_STATE`, `SET_ENABLED`, `CLEAR_CACHE`, `EXPORT_SRT`, `LOG_UPDATE` |
| `extension/make_assets.py` | 零外部依赖生成 4 尺寸 PNG 图标并打包 ZIP | 输出 `icons/icon{16,32,48,128}.png` 与 `YouTube-CC-Fixer-95-v6.1.zip` |
| `extension/verify_all.py` | 沙盒自动化测试（纯 ASCII、JS 语法、`subtitle_core.js` 单测、ZIP 完整性） | 沙盒严格命令：`python3 extension/verify_all.py --strict` |

---

## 5. 代码体检发现（v6.1 基线审计）

1. **已修复的界面显示问题（`popup.html`）**：
   - 原 RTF 导入稿中的 `popup.html` 在 HTML 标签内直接写了 `\u5bfc\u51fa .SRT` 等 JS 转义序列，浏览器会按字面原样显示 `\u...`。现已改为标准 HTML 数字实体 `&#x5BFC;&#x51FA; .SRT`，既保证 100% ASCII 安全不被剪贴板/RTF 损坏，又能在 Chrome 弹窗中正确渲染中文。
2. **已修复的 macOS 首装踩坑（`xcode-select` stub 拦截 `python3`）**：
   - 新 Mac 未安装 Xcode CLT 时直接调用 `python3` 会被 `/usr/bin/python3` 拦截弹窗并中止脚本。现已将 4 张已验证 PNG 图标内嵌进 1.1 脚本的 `base64` 解码写入步骤，并在 1.2 脚本中加入 `xcode-select -p` 安全探测与原生 `/usr/bin/zip` 兜底。
3. **后续可扩展优化方向（当前保留 v6.1 原逻辑，待用户指定新功能时修改）**：
   - `background.js` 中 `googleTranslateSingle` 的 `fetch` 暂无超时中断（`AbortController`），极端弱网下可能阻塞单个 worker。
   - `content.js` 的快捷键 `Alt+...` 在 macOS 上对应 `Option+...`，可按需增加自定义快捷键或 `Cmd/Ctrl` 兼容提示。
   - 若未来视频需要更精准的语境翻译，可在 `background.js` 的 `translateSlice` 中抽象翻译引擎接口。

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
