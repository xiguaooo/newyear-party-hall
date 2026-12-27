# 2027 元旦联欢会 · 互动游园大厅 + 老师配置工具

一套面向教室 Windows 触控一体机 / 投影大屏的双端离线软件：

1. **大屏使用端 `newyear-party-hall`**：九款协作、脑洞与温情游戏 + 七合一喜庆抽奖（单抽 / 五连 / 十连）。
2. **老师配置端 `party-config-tool`**：独立 GUI 管理软件，可视化维护奖池、概率、保底、题库、名单、中奖记录、祈愿审核、备份恢复与 CSV 导出。

两端共享同一份 `config/` 目录和同一个 Rust 核心库 `crates/party-core`，**零前端框架、零 CDN、零外链字体/图片/音频、运行期完全离线**。全部音效由 Web Audio API 实时合成，全部图标为内联 SVG。

---

## 一、目录结构

```text
newyear-party-hall/
├── Cargo.toml                         # Cargo Workspace
├── Cargo.lock
├── crates/
│   └── party-core/                    # 共享核心：模型 / 默认数据 / 校验 / 原子 IO / 抽奖 / 备份 / CSV
│       ├── Cargo.toml
│       ├── examples/dump_defaults.rs  # 导出浏览器预览使用的 defaults.json
│       ├── src/{lib,models,defaults,storage,lottery,backup,export}.rs
│       └── tests/core_tests.rs
├── src/                               # 软件 A 前端（大屏互动端）
│   ├── index.html / styles.css / app.js
│   ├── audio.js / fx.js
│   ├── offline-backend.js             # 仅浏览器预览使用的 localStorage 后端
│   ├── defaults.json                  # 预览默认数据（由 Rust 核心导出）
│   ├── lottery.js                     # 七合一抽奖 + 单抽/五连/十连网格揭晓
│   └── games/                         # 九款游戏
│       ├── number-bomb.js             # 1. 幸运数字雷
│       ├── idiom-chain.js             # 2. 成语飞花令
│       ├── draw-guess.js              # 3. 画笔接力赛
│       ├── bomb-pass.js               # 4. 击鼓传福
│       ├── quiz-show.js               # 5. 元旦趣味闯关
│       ├── emoji-guess.js             # 6. 猜梗大挑战
│       ├── charades-buzzer.js         # 7. 你比我猜 & 抢答
│       ├── would-you-rather.js        # 8. 默契二选一
│       └── blessing-wall.js           # 9. 新年祈愿签 & 祝福墙
├── src-admin/                         # 软件 B 前端（老师配置端）
│   ├── admin.html / admin.css / admin.js
│   ├── offline-backend.js             # 与 src/offline-backend.js 保持一致的副本
│   └── defaults.json
├── src-tauri/                         # 软件 A Tauri 宿主
├── src-tauri-admin/                   # 软件 B Tauri 宿主（独立 exe / 安装包）
└── .github/workflows/windows-build.yml
```

---

## 二、核心特性

### 共享配置引擎

- 首次启动自动在 `config/` 生成七个 JSON：`settings.json`、`state.json`、`prizes.json`、`words.json`、`history.json`、`blessings.json`、`roster.json`。
- 所有新增字段都用 `#[serde(default)]` 或等价默认逻辑兼容旧版文件；旧 `words.json` / `prizes.json` 放入即可加载并补齐新增题库与奖品属性。
- 读取时自动剥离 UTF-8 BOM（兼容 Windows 记事本），写入统一 UTF-8 无 BOM。
- 写入使用同目录临时文件 + `sync_all` + rename；抽奖、清空、恢复等跨文件操作先准备全部临时文件再提交。
- 进程内 `Mutex` + 跨进程 `.party-config.lock` 文件锁：配置端保存与大屏端抽奖同时发生也不会互相覆盖或超发库存。
- `.revision` 与七个 JSON 的 mtime/size 组成配置签名；大屏端每 3 秒、窗口聚焦、切换路由和抽奖前轻量检查，配置端保存后**无需刷新页面即可无感更新**，手工改 JSON 或按 `F9` 也能生效。
- 配置端存在未保存草稿时会提示外部变化，不会直接覆盖老师正在编辑的内容。

### 抽奖与保底

- 候选池：`enabled && stock > 0 && weight > 0`；连抽额外要求 `allow_in_batch`。
- `allow_repeat_in_batch=false` 时优先排除本批已抽奖品，用尽后自动回退并给出提示，不中断事务。
- 保底顺序严格为：UR 阈值优先 → SSR/UR 阈值 → 普通加权；按实际命中稀有度更新 `pity_since_ssr` / `pity_since_ur`，无可用保底库存时绝不假保底。
- `draw_prize_batch` 支持 1~20 连，单次锁内完成扣库存、写记录和更新状态；中途抽空返回 `partial=true` 与“实抽 X/Y 份”。
- 撤销记录会置 `undone=true` 并在奖品仍存在时补回 1 份库存。
- `reset_history(restore_stock)` 与恢复备份前都会自动生成快照；`restore_backup` 恢复前额外生成 `pre_restore` 保护快照。
- 历史与祈愿 CSV 写入 `config/exports/`，文件以 `EF BB BF`（UTF-8 BOM）开头，Excel 直接打开中文不乱码。

### 大屏互动端（软件 A）

- 温暖国潮元旦主题：朱红背景、宣纸卡片、香槟金线条、SVG 纸艺灯笼与回纹云饰。
- 九款游戏：幸运数字雷、成语飞花令、画笔接力赛（3 段盲画 + 回放）、击鼓传福（随机隐藏 15~45 秒，不显示数字倒计时）、元旦趣味闯关（四队记分）、猜梗大挑战、你比我猜 & 抢答器、默契二选一、新年祈愿签 & 灯笼祝福墙。
- 七种抽奖玩法：幸运大转盘、红包福气墙、金箔刮刮乐、九宫格盲盒、卷轴开箱、撕开祈愿袋、星轨流星。
- 顶部按配置只显示启用的玩法，支持单抽 / 五连 / 十连、实时奖池弹窗、有效中奖榜、可选记录中奖同学/小组，并可从名单随机抽同学。
- 现场提交的祈愿默认进入待审核状态；老师在配置端点击“通过展示”后，大屏自动出现在灯笼墙。
- 性能底线：无 `backdrop-filter`、无 WebGL；所有 CSS 关键帧只改变 `transform` / `opacity`；粒子同屏严格不超过 80 且静止自动停帧。

### 老师配置端（软件 B）

七个管理页：

1. 总览与校验：奖品数、库存、有效中奖数、保底进度、词库/名单/待审祈愿统计与可跳转校验报告。
2. 奖品池：启用、分组、稀有度、库存、权重、实时概率、连抽/保底资格、排序、新增/编辑/删除、按初始库存补满。
3. 抽奖规则与模式：七个玩法开关、默认档位、同批重复、保底阈值滑块/数字联动、当前计数重置、稀有度概率预览。
4. 词库与题库：8 个子标签、检索、单条编辑、批量粘贴预览与错误行提示、追加/覆盖草稿。
5. 班级名单：`姓名` 或 `学号,姓名,分组` 批量导入、筛选、排除、清零中奖次数、随机试抽。
6. 中奖记录与祈愿审核：筛选、分页、撤销并补回库存、导出 CSV、带自动备份的清空记录、祈愿通过/隐藏/删除/清空/导出。
7. 全局设置与备份恢复：活动标题/副标题/音量/静音/PIN、游戏参数、备份快照列表、立即备份、保护性恢复。

支持管理 PIN 锁屏；草稿独立保存，不会因切换页面丢失；切换配置目录后路径会记忆在配置端自己的应用数据目录。

---

## 三、配置文件与目录

### 默认配置目录优先级

1. 环境变量 `NEWYEAR_PARTY_CONFIG_DIR`（最高优先级）；
2. 配置端上次选择的目录（仅软件 B 持久化在应用数据目录的 `target.json`）；
3. 可执行文件同级 `config/`；
4. 无法取得 exe 路径时回退当前工作目录下的 `config/`。

**便携共享布局**：把两个 exe 放在同一个文件夹，运行时它们都会使用同级 `config/`，天然共享一份配置：

```text
NewYearParty/
├── newyear-party-hall.exe
├── party-config-tool.exe
└── config/
    ├── settings.json / state.json / prizes.json / words.json
    ├── history.json / blessings.json / roster.json
    ├── backups/
    └── exports/
```

如果两个软件分别安装到了不同目录，请在配置端顶部点击“切换目录”，选择大屏端正在使用的 `config/` 目录。

### 配置字段说明

- `settings.json`：活动文案、主题、默认音量/静音、管理 PIN、抽奖规则（保底开关、SSR/UR 阈值、同批重复、启用玩法、默认档位）与各游戏默认时长/范围。
- `state.json`：保底计数 `pity_since_ssr`、`pity_since_ur`、累计抽数 `total_draws`、最近备份时间。
- `prizes.json`：奖品数组；`initial_stock` 缺省时自动等于 `stock`，其余新增开关均有默认真值。
- `words.json`：8 组词库/题库（画猜、传福、比划、成语、闯关、Emoji、二选一、祈愿预设）。
- `history.json`：中奖记录，含 `record_id`、`batch_id`、`winner_name`、`pity_triggered`、`undone`。
- `blessings.json`：祈愿卡片，`approved=true` 才会出现在大屏灯笼墙。
- `roster.json`：班级名单、分组、学号、已中奖次数、排除状态。

---

## 四、本地运行

### 原生桌面开发

先安装 Rust、Tauri v2 CLI：

```bash
cargo install tauri-cli --version "^2" --locked
```

大屏端（软件 A）：

```bash
cd src-tauri
cargo tauri dev
```

配置端（软件 B）：

```bash
cd src-tauri-admin
cargo tauri dev
```

> 开发时默认配置目录在 `target/debug/config/`（exe 同级）。若想指定共享目录：
> `NEWYEAR_PARTY_CONFIG_DIR=/absolute/path/to/config cargo tauri dev`

### 浏览器快速预览（无需 Tauri 环境）

浏览器没有 Tauri 时自动启用 `offline-backend.js`：所有增删改查、抽奖、保底、撤销、备份恢复和 CSV 下载都在 `localStorage` 中执行，**只有浏览器模式才会降级，桌面端绝不吞错回退假数据**。

从仓库根目录启动静态服务器（让两端共享同一 origin / localStorage）：

```bash
python3 -m http.server 8765 -d .
```

打开：

- 大屏端：`http://localhost:8765/src/index.html`
- 配置端：`http://localhost:8765/src-admin/admin.html`

先清空浏览器 `localStorage` 可恢复默认题词与奖品。`defaults.json` 由共享核心导出，浏览器中的默认题库与 Rust 端保持一致。

---

## 五、Windows 离线运行与打包

### 编译安装包

在 Windows 项目根目录依次执行：

```powershell
cd src-tauri
cargo tauri build
cd ..\src-tauri-admin
cargo tauri build
```

两个 `tauri.conf.json` 都设置了：

```json
"webviewInstallMode": {
  "type": "offlineInstaller",
  "silent": false
}
```

因此构建 MSI / NSIS 安装包时会把 Microsoft Edge WebView2 Evergreen 离线安装程序一并内嵌，拷到完全断网的教室老 Win10 一体机后安装即可运行。

Workspace 共用根 `target/`，产物位于：

- 大屏端：`target/release/newyear-party-hall.exe`，安装包在 `target/release/bundle/nsis/` 与 `target/release/bundle/msi/`
- 配置端：`target/release/party-config-tool.exe`，安装包在 `target/release/bundle/nsis/` 与 `target/release/bundle/msi/`

> 不运行安装包、只复制裸 exe 时，`offlineInstaller` 不会随 exe 一起复制；目标机器需已装 WebView2。推荐用安装包，或把微软官方 WebView2 Fixed Version Runtime 与 exe 一起放进 U 盘并改用 `fixedRuntime` 配置。

### 便携 U 盘建议

1. 将两个 release exe 与 `config/` 放到同一目录（见上文便携共享布局）。
2. 若目标机没有 WebView2，先在联网机器运行官方离线安装器，或携带 Fixed Version Runtime 并按 `tauri.conf.json` 注释改为 `fixedRuntime`。
3. 现场先启动配置端检查奖品与保底，再启动大屏端；活动期间配置端点击“保存并同步”，大屏端无需重启。

### 自动构建工作流

`.github/workflows/windows-build.yml` 支持手动触发（`workflow_dispatch`）或推送 `v*` 标签，在 `windows-latest` 上执行：

1. `cargo test --workspace --locked`
2. 安装 Tauri v2 CLI
3. 依次构建两个应用的离线安装包
4. 上传 exe 与 `target/release/bundle/` 作为 GitHub Actions artifacts

工作流只上传 CI artifacts，不自动发布 Release，也不会由本仓库脚本自行 `git push`。

---

## 六、现场快捷键与防误触

大屏端已拦截右键菜单、拖拽、选中、`F5`、`F12`、`Ctrl+R/W/P/S`、`Ctrl+滚轮` 缩放和 `Alt+←/→`；全站禁双指缩放与触控滚动（祈愿墙和表格弹窗等必要区域除外）。

| 快捷键 | 作用 |
| --- | --- |
| `Esc` | 关闭当前弹窗 / 返回大厅 |
| `F9` / `Ctrl+Shift+H` | 立即热重载 `config/` |
| `F11` / `Ctrl+Shift+F` | 切换无边框全屏 |
| 左下角“场控” | 音量/静音、配置路径、打开目录、热重载、全屏、清空记录（自动备份，可选恢复库存） |

配置端不需要全屏，默认窗口 `1280 × 820`，可缩放，带原生“文件 / 查看”菜单栏。

---

## 七、测试与自检

```bash
# 轻量核心测试
cargo test -p party-core

# 全工作区测试（需要本机已安装 Tauri 的系统依赖）
cargo test --workspace

# 格式检查
cargo fmt --all -- --check
```

前端自检：

```bash
for f in src/*.js src/games/*.js src-admin/*.js; do node --check "$f" || exit 1; done
cmp src/offline-backend.js src-admin/offline-backend.js
cmp src/defaults.json src-admin/defaults.json
```

浏览器预览时请检查控制台无报错、网络面板无 404 / 外链资源；`src/` 与 `src-admin/` 中不存在 `reaction-duel.js`、粗口文案、`backdrop-filter` 或 WebGL。

---

## 八、已移除 / 明确不做

- 已彻底移除 `src/games/reaction-duel.js`（能量拔河、猛拍抢答等拼手速玩法）。
- 不使用 React / Vue / Angular / Tailwind / 任何 CDN 外链资源。
- 不使用 `backdrop-filter: blur()`、WebGL 或重型阴影动画。
- 不自动 `git push`；Windows 构建工作流仅准备好，需由维护者授权后推送触发。
