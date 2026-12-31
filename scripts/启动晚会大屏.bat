@echo off
chcp 65001 >nul
setlocal EnableExtensions
cd /d "%~dp0"
title 2027 元旦联欢会大屏启动器

if not exist "logs" mkdir "logs"

echo.
echo  ==================================================
echo   2027 元旦联欢会 · 大屏启动器（国潮晚会舞台版）
echo  ==================================================
echo.

if not exist "newyear-party-hall.exe" (
  color 0C
  echo  [ERROR] 未找到 Windows 版主程序 newyear-party-hall.exe
  echo  [HINT]  Windows 大屏必须运行 newyear-party-hall.exe，不能使用无扩展名的 macOS 程序。
  echo  [HINT]  请用老师配置端重新导出 U 盘部署包，或把 Windows 编译的 newyear-party-hall.exe 放到本目录。
  echo.
  pause
  endlocal & exit /b 2
)

if exist "start-hall.ps1" goto run_ps

echo  [ERROR] 缺少 start-hall.ps1，无法完成预检与日志启动。
echo  [HINT]  请重新导出完整 U 盘部署包。
set "EXITCODE=1"
goto done

:run_ps
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0start-hall.ps1"
set "EXITCODE=%ERRORLEVEL%"

:done
if not "%EXITCODE%"=="0" (
  echo.
  echo  [WARN] 启动器异常退出，退出码 %EXITCODE%，窗口保留供排查。
  pause
)
endlocal & exit /b %EXITCODE%
