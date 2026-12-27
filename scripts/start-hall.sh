#!/usr/bin/env bash
# 2027 元旦联欢会 · 大屏启动脚本（macOS / Linux 联调预检）
set -u

ROOT="${1:-$(cd "$(dirname "$0")" && pwd)}"
cd "$ROOT" || exit 1

LOG_DIR="$ROOT/logs"
mkdir -p "$LOG_DIR"
STAMP="$(date +%Y%m%d_%H%M%S)"
LOG_FILE="$LOG_DIR/launch_${STAMP}.log"

if [ -t 1 ]; then
  C_RESET=$'\033[0m'; C_OK=$'\033[32m'; C_WARN=$'\033[33m'; C_ERR=$'\033[31m'; C_INFO=$'\033[36m'
else
  C_RESET=""; C_OK=""; C_WARN=""; C_ERR=""; C_INFO=""
fi

log() {
  local level="$1"; shift
  local color="$C_RESET"
  case "$level" in
    OK) color="$C_OK" ;;
    WARN) color="$C_WARN" ;;
    ERR) color="$C_ERR" ;;
    INFO) color="$C_INFO" ;;
  esac
  local line="[$(date '+%H:%M:%S')] [$level] $*"
  printf '%s%s%s\n' "$color" "$line" "$C_RESET"
  printf '%s\n' "$line" >> "$LOG_FILE"
}

log INFO "启动日志：$LOG_FILE"
log INFO "部署目录：$ROOT"

# 1. 系统环境
log OK "系统环境：$(uname -s) $(uname -m) / $(uname -r)"

# 2. 主程序
EXE=""
for candidate in "$ROOT/newyear-party-hall" "$ROOT/newyear-party-hall.exe"; do
  if [ -f "$candidate" ]; then EXE="$candidate"; break; fi
done
if [ -z "$EXE" ]; then
  log ERR "未找到 newyear-party-hall 可执行文件，请将其与 config/ 放在同一目录。"
  log ERR "请使用配置端右上角「导出 U 盘部署包」，或在可执行文件同级放置大屏端程序。"
  exit 2
fi
if [ ! -x "$EXE" ]; then
  log WARN "可执行文件缺少执行权限，正在尝试 chmod +x：$EXE"
  chmod +x "$EXE" 2>/dev/null || true
fi
log OK "找到大屏端程序：$(basename "$EXE")（$(du -h "$EXE" | cut -f1)）"

# 3. WebView2（仅 Windows 需要；macOS/Linux 使用系统 WebView）
case "$(uname -s)" in
  MINGW*|MSYS*|CYGWIN*)
    log INFO "Windows 环境：请使用 启动晚会大屏.bat / start-hall.ps1 以检测 WebView2 Runtime。"
    ;;
  *)
    log OK "WebView2 Runtime：当前平台无需检查（macOS/Linux 使用系统 WebView）。"
    ;;
esac

# 4. 校验 config/*.json 与 5. programs.json 媒体完整性
CONFIG_DIR="$ROOT/config"
PY="$(command -v python3 || true)"
if [ -d "$CONFIG_DIR" ] && [ -n "$PY" ]; then
  TMP_OUT="$(mktemp "${TMPDIR:-/tmp}/party_precheck.XXXXXX")"
  "$PY" - "$ROOT" "$CONFIG_DIR" > "$TMP_OUT" 2>&1 <<'PYEOF'
import json, os, sys

root, cfg = sys.argv[1], sys.argv[2]
required = ["settings.json", "state.json", "prizes.json", "words.json",
            "history.json", "blessings.json", "roster.json", "programs.json"]
errors = 0
for name in required:
    path = os.path.join(cfg, name)
    if not os.path.exists(path):
        print("WARN\t配置缺少 %s（首次启动会自动补齐）" % name)
        continue
    try:
        with open(path, "r", encoding="utf-8-sig") as f:
            json.load(f)
        print("OK\t配置合法：%s" % name)
    except Exception as exc:
        errors += 1
        print("ERR\t配置 JSON 格式有误：%s -> %s" % (name, exc))

prog_path = os.path.join(cfg, "programs.json")
if errors == 0 and os.path.exists(prog_path):
    try:
        with open(prog_path, "r", encoding="utf-8-sig") as f:
            programs = json.load(f) or []
    except Exception:
        programs = []
    missing = 0
    for p in programs:
        if p.get("enabled") is False:
            continue
        title = p.get("title") or p.get("id") or "未命名节目"
        mtype = (p.get("media_type") or "none").lower()
        if mtype in ("video", "audio"):
            rel = (p.get("media_path") or "").strip()
            if not rel:
                missing += 1
                print("ERR\t节目《%s》缺少媒体路径（media_path）" % title)
                continue
            full = os.path.join(root, rel.replace("/", os.sep))
            if os.path.isfile(full) and os.path.getsize(full) > 0:
                size_mb = os.path.getsize(full) / 1048576.0
                print("OK\t节目《%s》媒体就绪：%s（%.1f MB）" % (title, rel, size_mb))
            else:
                missing += 1
                print("ERR\t节目《%s》找不到或为空：%s" % (title, rel))
        cover = (p.get("cover_path") or "").strip()
        if cover:
            full_cover = os.path.join(root, cover.replace("/", os.sep))
            if os.path.isfile(full_cover):
                print("OK\t节目《%s》封面就绪：%s" % (title, cover))
            else:
                print("WARN\t节目《%s》缺少封面：%s（将使用国潮默认封面）" % (title, cover))
    if missing:
        print("WARN\t共有 %d 个节目媒体文件缺失，请回到配置端重新导入或导出 U 盘包。" % missing)
    else:
        print("OK\tprograms.json 媒体预检通过。")
sys.exit(1 if errors else 0)
PYEOF
  PYCODE=$?
  while IFS=$'\t' read -r level msg; do
    case "$level" in
      OK) log OK "$msg" ;;
      WARN) log WARN "$msg" ;;
      ERR) log ERR "$msg" ;;
      *) log INFO "$level $msg" ;;
    esac
  done < "$TMP_OUT"
  rm -f "$TMP_OUT"
  if [ "$PYCODE" -ne 0 ]; then
    log ERR "配置文件存在 JSON 语法错误，已中止启动；请用配置端修复或恢复备份。"
    exit 3
  fi
elif [ ! -d "$CONFIG_DIR" ]; then
  log WARN "config/ 目录不存在，首次启动时主程序会自动生成默认配置。"
else
  log WARN "未找到 python3，跳过 JSON 合法性深度校验（主程序仍会读取并提示）。"
fi

# 6. 启动并记录 PID / 退出码
log INFO "正在启动大屏端……"
"$EXE" >> "$LOG_FILE" 2>&1 &
PID=$!
log OK "大屏端已启动，PID = $PID"
wait "$PID"
CODE=$?
if [ "$CODE" -eq 0 ]; then
  log OK "大屏端正常退出（退出码 0）。"
  exit 0
fi
log ERR "大屏端异常退出，退出码 $CODE。"
log ERR "排查建议：检查 config/ 配置、媒体文件路径、日志目录。"
APPDIR_LOG="$LOG_DIR/app_$(date +%Y%m%d).log"
if [ -f "$APPDIR_LOG" ]; then
  log INFO "-------------------- 应用日志末尾 20 行 --------------------"
  tail -n 20 "$APPDIR_LOG" | while IFS= read -r l; do log INFO "$l"; done
fi
exit "$CODE"
