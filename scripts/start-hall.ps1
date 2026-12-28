param(
  [string]$Root = ""
)

$ErrorActionPreference = "Continue"

if (-not $Root -or $Root.Trim() -eq "") {
  $Root = Split-Path -Parent $MyInvocation.MyCommand.Path
}
$Root = (Resolve-Path $Root).Path
Set-Location $Root

$LogDir = Join-Path $Root "logs"
if (-not (Test-Path $LogDir)) { New-Item -ItemType Directory -Path $LogDir | Out-Null }
$Stamp = Get-Date -Format "yyyyMMdd_HHmmss"
$LogFile = Join-Path $LogDir "launch_$Stamp.log"

function Write-Log {
  param([string]$Level, [string]$Message)
  $color = switch ($Level) {
    "OK"   { "Green" }
    "WARN" { "Yellow" }
    "ERR"  { "Red" }
    "INFO" { "Cyan" }
    default { "White" }
  }
  $line = "[{0}] [{1}] {2}" -f (Get-Date -Format "HH:mm:ss"), $Level, $Message
  Write-Host $line -ForegroundColor $color
  Add-Content -Path $LogFile -Value $line -Encoding UTF8
}

function Show-Tail {
  param([string]$Path, [int]$Lines = 20)
  if (Test-Path $Path) {
    $tail = Get-Content -Path $Path -Tail $Lines -ErrorAction SilentlyContinue
    if ($tail) {
      Write-Host "-------------------- 日志末尾 20 行 --------------------" -ForegroundColor DarkGray
      $tail | ForEach-Object { Write-Host $_ -ForegroundColor Gray }
      Write-Host "-------------------------------------------------------" -ForegroundColor DarkGray
    }
  }
}

Write-Log "INFO" "启动日志：$LogFile"
Write-Log "INFO" "部署目录：$Root"

# 1. 系统环境
try {
  $os = Get-CimInstance Win32_OperatingSystem -ErrorAction Stop
  Write-Log "OK" "系统环境：$($os.Caption) / PowerShell $($PSVersionTable.PSVersion)"
} catch {
  Write-Log "OK" "系统环境：$([Environment]::OSVersion.VersionString) / PowerShell $($PSVersionTable.PSVersion)"
}
$is64 = [Environment]::Is64BitOperatingSystem
Write-Log "INFO" "系统位数：$(if ($is64) { '64 位' } else { '32 位（建议使用 64 位系统）' })"


Write-Log "INFO" ("处理器核心数：{0} / 用户名：{1} / 计算机名：{2}" -f [Environment]::ProcessorCount, [Environment]::UserName, [Environment]::MachineName)
try {
  $disk = Get-PSDrive -Name ($Root.Substring(0, 1)) -ErrorAction Stop
  Write-Log "INFO" ("所在磁盘剩余空间：{0:N2} GB" -f ($disk.Free / 1GB))
} catch { }

# 2. 主程序
$exe = Join-Path $Root "newyear-party-hall.exe"
if (-not (Test-Path $exe)) {
  Write-Log "ERR" "未找到 newyear-party-hall.exe，请把它和 config/ 放在同一目录。"
  Write-Log "ERR" "请使用配置端右上角「导出 U 盘部署包」，或在可执行文件同级放置大屏端程序。"
  Show-Tail $LogFile 20
  exit 2
}
$exeInfo = Get-Item $exe
Write-Log "OK" ("找到大屏端程序：{0}（{1:N1} MB）" -f $exeInfo.Name, ($exeInfo.Length / 1MB))

# 3. WebView2 Runtime（Windows）
$wv2Found = $false
$keys = @(
  "HKLM:\SOFTWARE\WOW6432Node\Microsoft\EdgeUpdate\Clients\{F3017226-FE2A-4295-8BDF-00C3A9A7E4C5}",
  "HKLM:\SOFTWARE\Microsoft\EdgeUpdate\Clients\{F3017226-FE2A-4295-8BDF-00C3A9A7E4C5}",
  "HKCU:\SOFTWARE\Microsoft\EdgeUpdate\Clients\{F3017226-FE2A-4295-8BDF-00C3A9A7E4C5}"
)
foreach ($k in $keys) {
  try {
    $pv = (Get-ItemProperty -Path $k -Name pv -ErrorAction Stop).pv
    if ($pv -and $pv -ne "0.0.0.0") {
      Write-Log "OK" "WebView2 Runtime：已安装（版本 $pv）"
      $wv2Found = $true
      break
    }
  } catch { }
}
if (-not $wv2Found) {
  $fixed = Get-ChildItem -Path $Root -Directory -Filter "WebView2*" -ErrorAction SilentlyContinue | Select-Object -First 1
  if ($fixed) {
    Write-Log "WARN" "注册表未检测到 WebView2，但同目录发现 $($fixed.Name)，将尝试使用便携运行时。"
  } else {
    Write-Log "WARN" "未检测到 WebView2 Runtime。若启动后白屏，请先安装微软 WebView2 离线安装包。"
  }
}

# 4. 校验 config/*.json
$ConfigDir = Join-Path $Root "config"
if (-not (Test-Path $ConfigDir)) {
  Write-Log "WARN" "config/ 目录不存在，首次启动时主程序会自动生成默认配置。"
} else {
  $required = @("settings.json", "state.json", "prizes.json", "words.json", "history.json", "blessings.json", "roster.json", "programs.json")
  $jsonErrors = 0
  foreach ($name in $required) {
    $path = Join-Path $ConfigDir $name
    if (-not (Test-Path $path)) {
      Write-Log "WARN" "配置缺少 $name（首次启动会自动补齐）"
      continue
    }
    try {
      $raw = Get-Content -Path $path -Raw -Encoding UTF8
      $raw = $raw.TrimStart([char]0xFEFF)
      $null = $raw | ConvertFrom-Json -ErrorAction Stop
      Write-Log "OK" "配置合法：$name"
    } catch {
      $jsonErrors += 1
      Write-Log "ERR" "配置 JSON 格式有误：$name -> $($_.Exception.Message)"
    }
  }
  if ($jsonErrors -gt 0) {
    Write-Log "ERR" "共有 $jsonErrors 个配置文件损坏，请用配置端修复或恢复备份后再启动。"
    Show-Tail $LogFile 20
    exit 3
  }
}

# 5. 校验 programs.json 媒体完整性
$ProgramsPath = Join-Path $ConfigDir "programs.json"
if (Test-Path $ProgramsPath) {
  try {
    $programs = Get-Content -Path $ProgramsPath -Raw -Encoding UTF8 | ConvertFrom-Json
    if ($null -eq $programs) { $programs = @() }
    $programList = @($programs)
    $missing = 0
    foreach ($p in $programList) {
      if ($p.enabled -eq $false) { continue }
      $title = if ($p.title) { $p.title } else { $p.id }
      if ($p.media_type -eq "video" -or $p.media_type -eq "audio") {
        $rel = [string]$p.media_path
        if (-not $rel) {
          $missing += 1
          Write-Log "ERR" "节目《$title》缺少媒体路径（media_path）"
          continue
        }
        $full = Join-Path $Root ($rel -replace "/", "\")
        if (Test-Path $full) {
          $len = (Get-Item $full).Length
          if ($len -le 0) {
            $missing += 1
            Write-Log "ERR" "节目《$title》媒体文件为空：$rel"
          } else {
            Write-Log "OK" ("节目《{0}》媒体就绪：{1}（{2:N1} MB）" -f $title, $rel, ($len / 1MB))
          }
        } else {
          $missing += 1
          Write-Log "ERR" "节目《$title》找不到媒体文件：$rel"
        }
      }
      if ($p.cover_path) {
        $coverRel = [string]$p.cover_path
        $coverFull = Join-Path $Root ($coverRel -replace "/", "\")
        if (Test-Path $coverFull) {
          Write-Log "OK" "节目《$title》封面就绪：$coverRel"
        } else {
          Write-Log "WARN" "节目《$title》缺少封面：$coverRel（将使用国潮默认封面）"
        }
      }
    }
    if ($missing -gt 0) {
      Write-Log "WARN" "共有 $missing 个节目媒体文件缺失，节目展演时可能无画面/声音，请回到配置端重新导入或导出 U 盘包。"
    } else {
      Write-Log "OK" "programs.json 媒体预检通过。"
    }
  } catch {
    Write-Log "ERR" "解析 programs.json 失败：$($_.Exception.Message)"
  }
}

# 6. 启动并记录 PID / 退出码
Write-Log "INFO" "正在启动大屏端……"
try {
  $proc = Start-Process -FilePath $exe -WorkingDirectory $Root -PassThru
  Write-Log "OK" "大屏端已启动，PID = $($proc.Id)"
  $proc.WaitForExit()
  $code = $proc.ExitCode
  if ($code -eq 0) {
    Write-Log "OK" "大屏端正常退出（退出码 0）。"
    exit 0
  }
  Write-Log "ERR" "大屏端异常退出，退出码 $code。"
  Write-Log "ERR" "排查建议：检查 config/ 配置、媒体文件路径、WebView2 Runtime；日志保存在 logs/ 目录。"
  Show-Tail (Join-Path $LogDir ("app_{0}.log" -f (Get-Date -Format "yyyyMMdd"))) 20
  Show-Tail $LogFile 20
  exit $code
} catch {
  Write-Log "ERR" "启动失败：$($_.Exception.Message)"
  Show-Tail $LogFile 20
  exit 4
}
