# 2027 元旦狂欢夜 · 互动游戏大厅 & 三合一荣耀抽奖系统

基于 **Tauri v2（Rust 后端 + 原生 HTML/CSS/JS 前端）** 打造，专为**教室老款 Windows 触控一体机**与**完全离线 U 盘拷贝场景**深度优化。

- **零重型前端框架、零 CDN 外链**：无 React/Vue、无外链字体/图片/音频，全部图标使用内联 SVG，全部音效由 Web Audio API 现场程序化合成。
- **硬件友好性能底线**：禁用 `backdrop-filter: blur()` 与重型 WebGL/阴影动画，所有动效走 `transform` 与 `opacity`；粒子/彩带/星空统一由轻量 2D Canvas 渲染，同屏严格不超过 80 粒子且静止自动停帧。
- **原生多点触控体验**：全局禁用双指缩放、滚屏与长按选字，所有游戏按钮、画板、双人对战、撕袋拉手与抢答器均基于 `PointerEvent`（按 `pointerId` 独立追踪）。

---

## 目录结构

```
newyear-party-hall/
├── README.md
├── src/                        # 原生离线前端（零打包器）
│   ├── index.html
│   ├── styles.css
│   ├── audio.js                # Web Audio 程序化音效引擎
│   ├── fx.js                   # <= 80 粒子 2D Canvas 特效层
│   ├── app.js                  # Tauri v2 IPC 桥接、防误触拦截与路由
│   ├── lottery.js              # 3 合 1 抽奖（CS卷轴 / 撕盲袋 / 星轨流星）
│   └── games/
│       ├── number-bomb.js      # 数字炸弹（1~100 压缩 + 引信）
│       ├── reaction-duel.js    # 极限反应对抗（BO3/BO5 三小关）
│       ├── draw-guess.js       # 你画我猜 & 3段盲画接力（10% 衔接 + 回放）
│       ├── bomb-pass.js        # 拆弹传话（随机隐藏 15~45s + 心跳压迫）
│       └── charades-buzzer.js  # 你比我猜 / 2&4人触控抢答器
└── src-tauri/
    ├── Cargo.toml
    ├── build.rs
    ├── tauri.conf.json         # 已配置 offlineInstaller + 无边框全屏
    ├── capabilities/
    │   └── default.json
    ├── icons/                  # 黑金星徽应用图标（PNG + Windows ICO）
    └── src/
        ├── main.rs
        └── lib.rs              # config/ 自动生成、BOM 容错、原子读写、3+1 命令
```

---

## 本地运行与打包（Windows 推荐）

### 1. 环境准备
1. 安装 Rust（`stable-x86_64-pc-windows-msvc`）与 Visual Studio Build Tools（勾选「使用 C++ 的桌面开发」）。
2. 安装 Tauri v2 CLI（二选一）：
   ```bash
   cargo install tauri-cli --version "^2" --locked
   ```
   （或使用 `npm i -g @tauri-apps/cli@^2` 后运行 `tauri dev` / `tauri build`。）

### 2. 开发运行
在项目根目录 `newyear-party-hall/` 执行：
```bash
cargo tauri dev
```

### 3. 编译生产安装包 / 可执行文件
```bash
cargo tauri build
```
- 生成的免安装单文件位于 `src-tauri/target/release/newyear-party-hall.exe`。
- 生成的安装包（MSI / NSIS）位于 `src-tauri/target/release/bundle/`。

---

## 老款 Windows 10 一体机 WebView2 离线部署指南

`src-tauri/tauri.conf.json` 已默认配置：

```json
"bundle": {
  "windows": {
    "webviewInstallMode": {
      "type": "offlineInstaller",
      "silent": false
    }
  }
}
```

### 方案一：离线安装包（推荐，已默认开启）
- 执行 `cargo tauri build` 时，Tauri 会将 **Microsoft Edge WebView2 Evergreen 离线安装程序**（约 +127MB）内嵌进安装包（MSI / NSIS）。
- 拷贝到完全断网的老 Win10 一体机后双击安装即可自动补齐运行库，无需联网下载。

### 方案二：U 盘绿色便携版（`fixedRuntime` 固定版本运行时）
如果希望完全不往教室一体机装系统组件，可改为便携版：
1. 前往微软官方 WebView2 Runtime 下载页获取 **Fixed Version**（例如 `Microsoft.WebView2.FixedVersionRuntime.xxx.x64.cab`）。
2. 解压至 `src-tauri/webview2-runtime/` 目录。
3. 将 `src-tauri/tauri.conf.json` 中 `webviewInstallMode` 改为：
   ```json
   "webviewInstallMode": {
     "type": "fixedRuntime",
     "path": "./webview2-runtime"
   }
   ```
4. 重新执行 `cargo tauri build`，把生成的 `exe` 连同固定运行时目录拷进 U 盘即可即插即用。

---

## 现场热重载 `config/` 配置说明

软件启动时会自动在**可执行文件同级目录**检测并生成 `config/` 文件夹及以下三个 JSON 文件（若文件不存在，会自动写入趣味示例默认数据；读取时自动剥离 UTF-8 BOM，兼容 Windows 记事本直接编辑）：

1. **`config/words.json`**：四个游戏分类词库
   - `draw_guess`：你画我猜 / 盲画接力词条数组
   - `bomb_pass`：拆弹传话话题数组
   - `charades`：你比我猜词条数组
   - `quiz`：听歌/常识抢答题数组（每项包含 `question`、`answer`、`category`）
2. **`config/prizes.json`**：奖品池数组
   - 每项包含：`id`（唯一ID）、`name`（奖品名）、`rarity`（`R`/`SR`/`SSR`/`UR`）、`stock`（剩余库存）、`weight`（抽取权重，数值越大越容易抽中）。
   - 每次开奖由 Rust 端实时按权重随机并**原子写入**扣减库存，防止跳闸断电写坏文件。
3. **`config/history.json`**：中奖记录数组
   - 每次开奖自动追加记录（时间、奖品ID、奖品名、稀有度、抽中模式），重启不丢失。

### 现场快捷键（主持人专用）
- `Esc`：随时一键返回大厅首页（若场控弹窗打开则先关闭弹窗）
- `F9`（或 `Ctrl+Shift+H`）：热重载 `config/` 下的词库、奖品与历史记录，**无需重启软件**
- `F11`（或 `Ctrl+Shift+F`）：切换无边框全屏（方便临时切回桌面用记事本改 `config/`）
- 左下角「场控」按钮：调节音量/静音、查看目录路径、热重载、一键清空彩排测试记录（需二次点击确认）。
- 已屏蔽右键菜单、`F5`、`F12`、`Ctrl+R`、`Ctrl+W`、`Ctrl+P`、`Ctrl+S` 与双指/Ctrl 滚轮缩放。

---

## 浏览器快速预览

在打包 Rust/Tauri 环境之前，也可以直接在任意现代浏览器预览完整 UI 与玩法（自动启用 `localStorage` 模拟后端奖池与词库）：

```bash
python3 -m http.server 8765 -d src
# 打开 http://localhost:8765
```
