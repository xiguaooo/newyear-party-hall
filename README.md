# 2027 元旦联欢会 · 国潮晚会大屏 + 老师配置端

一套面向教室 Windows 触控一体机 / 投影大屏的双端离线软件：

1. **大屏使用端 `newyear-party-hall`**：默认首页「节目展演」音视频舞台 + 十款精选互动游戏（含八上全科内置/AI 题库与语音飞花令）+ 七合一游戏级抽奖（单抽 / 五连 / 十连）。
2. **老师配置端 `party-config-tool`**：极简清爽 GUI，一屏看懂、两步配完，支持节目单、奖品池、抽奖规则、题库、名单、中奖与祈愿、全局设置与备份恢复，以及**一键导出 U 盘部署包**。

两端共享同一份 `config/` 目录和 Rust 核心库 `crates/party-core`，**零前端框架、零 CDN、零外链资源、运行期完全离线**。全部音效由 Web Audio API 实时合成，全部图标为内联 SVG。

视觉方向为**华丽国潮晚会风**：深绯红剧场渐变、流动金色聚光灯、全屏 Canvas 烟花与金粉粒子、发光纸艺灯笼、流光毛玻璃卡片、3D 翻转闪卡与全屏冲击波。现代浏览器 / WebView2 可流畅承载全部特效。

---

## 一、目录结构

```text
newyear-party-hall/
├── Cargo.toml / Cargo.lock             # Cargo Workspace
├── crates/party-core/                  # 共享核心
│   ├── src/{lib,models,defaults,storage,lottery,backup,export}.rs
│   ├── src/{media,bundle,logging}.rs   # 本地媒体服务 / U 盘包 / 运行日志
│   ├── examples/dump_defaults.rs
│   └── tests/core_tests.rs
├── src/                                # 大屏互动端
│   ├── index.html / styles.css / app.js
│   ├── audio.js / fx.js                # 离线音效 / 全屏烟花金粉冲击波
│   ├── programs.js                     # 节目展演舞台（视频 / 黑胶频谱 / 报幕）
│   ├── offline-backend.js              # 仅浏览器预览用 localStorage 后端
│   ├── defaults.json
│   ├── lottery.js                      # 七合一抽奖 + 单抽/五连/十连盛典
│   └── games/                          # 八款游戏
│       ├── number-bomb.js / draw-guess.js / bomb-pass.js
│       ├── quiz-show.js / emoji-guess.js / charades-buzzer.js
│       └── would-you-rather.js / blessing-wall.js
├── src-admin/                          # 老师配置端（模块化页面）
│   ├── admin.html / admin.css
│   ├── admin.js                        # 核心壳层：状态/草稿/校验/弹窗/热同步/导出包
│   ├── admin-overview.js / admin-programs.js / admin-prizes.js
│   ├── admin-lottery.js / admin-words.js / admin-roster.js
│   ├── admin-records.js / admin-settings.js
│   ├── offline-backend.js              # 与 src/offline-backend.js 保持一致
│   └── defaults.json                   # 与 src/defaults.json 保持一致
├── src-tauri/                          # 软件 A Tauri 宿主（含 127.0.0.1 媒体服务）
├── src-tauri-admin/                    # 软件 B Tauri 宿主
├── scripts/                            # 随 U 盘包分发的启动脚本与说明
│   ├── 启动晚会大屏.bat
│   ├── start-hall.ps1
│   ├── start-hall.sh
│   └── 使用说明.txt
└── .github/workflows/windows-build.yml
```

---

## 二、核心特性

### 共享配置引擎（8 个 JSON）

首次启动自动在 `config/` 生成 8 个 JSON：`settings.json`、`state.json`、`prizes.json`、`words.json`、`history.json`、`blessings.json`、`roster.json`、`programs.json`。

- 所有新增字段兼容旧版文件；读取自动剥离 UTF-8 BOM，写入统一 UTF-8 无 BOM。
- 写入使用同目录临时文件 + `sync_all` + rename；跨文件操作原子提交。
- 进程内 `Mutex` + 跨进程 `.party-config.lock` 文件锁，配置端保存与大屏抽奖并发也不会超发库存。
- `.revision` + 文件 mtime/size 组成配置签名；大屏端每 3 秒 / 聚焦 / 切换舞台 / 抽奖前自动热同步。

### 节目展演（默认首页，`config/programs.json`）

```json
{
  "id": "prog_001",
  "order": 1,
  "title": "开场大片：我们的 2026 回顾",
  "author": "宣传委员 · 全班供稿",
  "category": "视频",
  "duration": "03:45",
  "description": "记录运动会、秋游与课堂里的闪光瞬间",
  "media_type": "video",
  "media_path": "media/videos/prog_001.mp4",
  "cover_path": "media/covers/prog_001.jpg",
  "enabled": true
}
```

- `media_type` 支持 `video` / `audio` / `none`（纯报幕）。
- `media_path`、`cover_path` **必须**是相对部署根目录的 `media/...` 路径；绝对路径、`..` 穿越一律校验报错；Windows 反斜杠相对路径会先归一化为 `/` 再校验。
- **离线媒体服务**：大屏端与配置端内置只监听 `127.0.0.1:0` 的静态服务，严格限制在 `media/` 内防路径穿越，支持 **HTTP Range 206** 拖动进度条、正确 MIME 与 CORS，通过 `get_media_base_url` 暴露给前端。
- **视频模式**：全屏级 `<video>`，播放/暂停、拖动进度、快退/快进 10 秒、音量、0.75×~2.0× 倍速、全屏；播完显示上一节目 / 下一节目 / 进入游戏互动。
- **音频模式**：旋转黑胶唱片 + `AudioContext AnalyserNode` 实时频谱律动 + 大字标题/作者/简介。
- **纯报幕模式**：鎏金报幕卡 + 聚光灯舞台。

### 游戏级抽奖（七合一 + 单抽 / 五连 / 十连）

- 候选池：`enabled && stock > 0 && weight > 0`；连抽额外要求 `allow_in_batch`。
- 保底顺序：UR 阈值优先 → SSR/UR 阈值 → 普通加权；无可用保底库存绝不假保底。
- **星轨流星（meteor）**：全屏星海，R 霁蓝 → SR 中途璀璨紫 → SSR 紫转耀眼金光 + 震屏 → UR 暗金虹光爆屏 + 白色闪光 + 全屏冲击波 + 升调大三和弦琶音。
- **卷轴开箱（reel）**：双层激光准星 + 高速运动模糊 + 最后 2.8 秒极限减速“哒哒哒” + 金/红大奖擦肩悬念。
- **撕开祈愿袋（bag）**：金属镭射随手指倾斜，15% 锁定结果，30% 裂缝迸光与火花，90% 上下炸裂飞散，喜庆口号（“金光乍现！”“鸿运当头！”“传说降临！”）。
- **大转盘 / 红包福气墙+红包雨 / 金箔刮刮乐（40% 揭晓）/ 九宫格盲盒** 全部 3D 流光升级。
- **五连 / 十连揭晓**：按本批最高稀有度先播放变色光爆演出，再全屏暗场逐张 3D 翻牌闪卡，SSR/UR 自动触发金虹光晕与烟花雨。
- 撤销记录自动补回 1 份库存；恢复库存清空记录时会同步清零 `pity_since_ssr`、`pity_since_ur`、`total_draws`。

### 八大互动游戏

幸运数字雷、画笔接力赛、击鼓传福、元旦趣味闯关、猜梗大挑战、你比我猜 & 抢答、默契二选一、新年祈愿签 & 祝福墙。全部套用流光毛玻璃 + 舞台聚光灯 + 烟花庆祝皮肤，交互零退化；旧版拼手速玩法已彻底移除。

### 老师配置端（8 页，极简模块化）

1. **总览与校验**：节目/库存/保底/题库/待审统计、校验问题一键跳转、快捷入口。
2. **节目单**：新增/编辑/排序/启用/删除、本地视频/音频/封面一键导入（复制进 `media/` 并自动填相对路径）、试播。
3. **奖品池**：增删改、实时概率%、权重、库存/初始库存、启用/连抽/保底资格、按初始库存补满。
4. **抽奖规则与模式**：七玩法开关、默认档位、同批重复、保底阈值、概率预览、重置保底。
5. **题库与词库**：7 分类标签、搜索、逐条编辑、可折叠批量粘贴导入（追加/覆盖）。
6. **班级名单**：增删改、分组筛选、排除、批量粘贴导入、随机试排、清零中奖次数。
7. **中奖与祈愿**：筛选分页、撤销补库存、导出 CSV、清空记录（可选恢复库存并清零保底）；祈愿通过/隐藏/删除/清空/导出 CSV。
8. **全局设置与备份**：活动文案、音量、默认静音、PIN、折叠游戏参数、备份快照创建/恢复（恢复前自动 `pre_restore` 保护快照）。

每页顶部只保留清晰的「新增」按钮与「保存生效」主按钮，其余高级操作收纳在可折叠区域。

### 一键导出 U 盘部署包

配置端右上角常驻醒目按钮「导出 U 盘部署包」：

1. 自动预检启用节目缺失的视频/音频/封面并醒目提示；
2. 选择输出文件夹后生成 `NewYearParty_2027_Bundle/`（若目录已存在只增量更新，绝不删除原有文件，覆盖 JSON 前自动备份到 `config_backup_时间戳/`）：
   - `config/`：全部 8 个最新 JSON + `.portable-config` 便携标记（防止配置端串用旧电脑目录指针）；
   - `media/`：全量增量复制整个媒体目录（含 `media/music/` 背景音乐，不遗漏未被节目单引用的 BGM）；
   - `logs/`：日志目录；
   - `启动晚会大屏.bat` / `start-hall.ps1` / `start-hall.sh` / `使用说明.txt`；
   - 自动查找并只打包带 `MZ` 头的 Windows `newyear-party-hall.exe`（推荐放在 `target/windows-runtime/`，由 Windows CI 构建产出），同时附带可选的 `party-config-tool.exe` 与微软 WebView2 离线安装器，老电脑缺 WebView2 时脚本自动离线安装。
3. 导出结果弹窗明确区分「Windows .exe 已打包」与「仅配置已导出、不能在 Windows 启动」，避免拿 Mac 包去 Windows 大屏踩空。

### 带日志自检的启动脚本

- 自动生成 `logs/launch_YYYYMMDD_HHMMSS.log`，控制台彩色输出并同步写日志。
- 启动前依次检查：系统环境 → 主程序 → WebView2 Runtime（Windows）→ `config/*.json` 合法性 → `programs.json` 启用节目的媒体/封面存在性与体积。
- 启动并记录 PID 与退出码；异常退出保留窗口并显示最后 20 行日志与排查建议。
- 大屏端同步把运行事件写入 `logs/app_YYYYMMDD.log`，场控弹窗提供「打开日志目录」。

### 安全与审查修复

- 大屏端 `load_config` 返回前脱敏清空 `settings.admin_pin`。
- CSV 导出对以 `=`、`+`、`-`、`@` 开头的单元格前置 `'`，防公式注入。
- 媒体导入与媒体服务双重防路径穿越（含符号链接逃逸）。
- CI 增加 `src/` 与 `src-admin/` 镜像文件 `diff` 校验与 JS 语法检查。

---

## 三、默认配置与便携布局

```text
NewYearParty_2027_Bundle/
├── config/                  # 8 个 JSON（含 programs.json）
├── media/
│   ├── videos/              # 视频节目
│   ├── audio/               # 音频节目
│   └── covers/              # 封面图片
├── logs/                    # launch_*.log 与 app_*.log
├── newyear-party-hall.exe   # 大屏端主程序
├── 启动晚会大屏.bat
├── start-hall.ps1
├── start-hall.sh
└── 使用说明.txt
```

配置目录优先级：环境变量 `NEWYEAR_PARTY_CONFIG_DIR` → 配置端记忆目录 → 可执行文件同级 `config/` → 当前工作目录 `config/`。部署根目录即 `config/` 的父目录，`media/` 与 `logs/` 与其同级。

---

## 四、本地运行与浏览器预览

### 原生桌面开发

```bash
cargo install tauri-cli --version "^2" --locked

cd src-tauri && cargo tauri dev          # 大屏端
cd src-tauri-admin && cargo tauri dev    # 配置端
```

指定共享配置目录：`NEWYEAR_PARTY_CONFIG_DIR=/absolute/path/to/config cargo tauri dev`

### 浏览器快速预览（无需 Tauri）

浏览器没有 Tauri 时自动启用 `offline-backend.js`（localStorage 后端，仅浏览器降级，桌面端绝不吞错）：

```bash
python3 -m http.server 8765 -d .
```

- 大屏端：`http://localhost:8765/src/index.html`
- 配置端：`http://localhost:8765/src-admin/admin.html`

浏览器预览可使用全部游戏、抽奖与配置编辑；媒体导入、系统文件夹选择、导出 U 盘包、打开系统目录等桌面能力需在桌面端使用。

---

## 五、Windows 离线运行与打包

```powershell
cd src-tauri
cargo tauri build
cd ..\src-tauri-admin
cargo tauri build
```

两个 `tauri.conf.json` 均配置 `webviewInstallMode: offlineInstaller`，安装包内嵌 WebView2 离线安装程序，适合完全断网的教室机器。

`.github/workflows/windows-build.yml`（手动触发或 `v*` 标签）执行：

1. 校验 `src/` 与 `src-admin/` 镜像文件一致、脚本存在；
2. 全部 JS `node --check`；
3. `cargo test --workspace --locked`；
4. 安装 Tauri v2 CLI 并依次构建双端离线安装包；
5. 上传 exe 与安装包 artifacts。工作流不自动发布 Release，也不自动 `git push`。

---

## 六、现场快捷键与场控

大屏端拦截右键菜单、拖拽、选中、`F5`、`F12`、`Ctrl+R/W/P/S`、`Ctrl+滚轮` 缩放等。

| 快捷键 / 按钮 | 作用 |
| --- | --- |
| 顶部「节目展演 / 互动游戏 / 幸运抽奖」 | 三大主舞台一键切换 |
| 右上角静音 / 全屏 / 场控图标 | 静音、无边框全屏、打开场控台 |
| `Esc` | 关闭播放台 / 弹窗，或返回互动游戏大厅 |
| `F9` / `Ctrl+Shift+H` | 立即热重载 `config/` |
| `F11` / `Ctrl+Shift+F` | 切换无边框全屏 |
| 场控台 | 音量、静音、配置路径、打开配置目录、打开日志目录、全屏、清空记录（自动备份，可选恢复库存并清零保底） |

---

## 七、测试与自检

```bash
# Rust 核心测试（含节目单、媒体导入防穿越、U 盘包、Range 206、保底清零、CSV 防注入）
cargo test -p party-core --locked

# 全工作区测试（需要本机 Tauri 系统依赖）
cargo test --workspace --locked

# 前端语法与镜像文件校验
for f in src/*.js src/games/*.js src-admin/*.js; do node --check "$f" || exit 1; done
cmp src/offline-backend.js src-admin/offline-backend.js
cmp src/defaults.json src-admin/defaults.json

# 启动脚本语法
bash -n scripts/start-hall.sh
```

---

## 八、已移除 / 明确不做

- 已彻底移除旧版拼手速玩法及其词库残留。
- 不使用 React / Vue / Angular / Tailwind / 任何 CDN 外链资源。
- 不使用 WebGL；全部特效由 CSS + Canvas 2D + Web Audio API 完成，无外链字体/图片/音频。
- 严禁在 `programs.json` 中使用绝对路径或 `..`；媒体只允许通过配置端导入或放在 `media/` 下。
- 不自动 `git push`；Windows 工作流只构建 artifacts。
