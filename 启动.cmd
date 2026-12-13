@echo off
rem  This file is intentionally ASCII-only: cmd.exe can mis-parse UTF-8 text in a
rem  batch file (a Chinese line may turn into an unknown command). All Chinese
rem  messages are printed by the Node server instead.
chcp 65001 >nul
title OpenCard Portable
cd /d "%~dp0"

rem ---- 1. pick the Node runtime: bundled first, system only as fallback ----
if exist "%~dp0runtime\node.exe" (
  set "NODE_EXE=%~dp0runtime\node.exe"
  set "NODE_SOURCE=bundled"
) else (
  where node >nul 2>nul
  if errorlevel 1 (
    echo [ERROR] Node.js not found, and runtime\node.exe is missing.
    echo [ERROR] Copy the whole folder, or rebuild the product on a dev machine.
    pause
    exit /b 1
  )
  set "NODE_EXE=node"
  set "NODE_SOURCE=system"
)

rem ---- 2. run the local server (it prints the library / data paths) ----
if not defined OPENCARD_WEB_PORT set "OPENCARD_WEB_PORT=1420"
echo Starting OpenCard Portable...
echo   Node runtime: %NODE_SOURCE%
echo   URL: http://127.0.0.1:%OPENCARD_WEB_PORT%
if not defined OPENCARD_WEB_NO_BROWSER start "" /b cmd /c "ping -n 3 127.0.0.1 >nul & start http://127.0.0.1:%OPENCARD_WEB_PORT%"
"%NODE_EXE%" "server\server.mjs"
echo.
echo Service stopped.
pause
