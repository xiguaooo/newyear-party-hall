@echo off
chcp 65001 >nul
cd /d "%~dp0"
set "NEWYEAR_PARTY_CONFIG_DIR=%~dp0config"
if not exist "party-config-tool.exe" (
  echo [错误] 未找到 party-config-tool.exe，请确认它与本脚本在同一文件夹。
  pause
  exit /b 2
)
start "" "%~dp0party-config-tool.exe"
