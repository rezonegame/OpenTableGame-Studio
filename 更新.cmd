@echo off
rem  ASCII-only on purpose (see the note in 启动.cmd).
chcp 65001 >nul
title OpenCard Portable - Update
cd /d "%~dp0"

if exist "%~dp0runtime\node.exe" (
  set "NODE_EXE=%~dp0runtime\node.exe"
) else (
  where node >nul 2>nul
  if errorlevel 1 (
    echo [ERROR] Node.js not found, and runtime\node.exe is missing.
    echo [ERROR] Update needs Node.js.
    pause
    exit /b 1
  )
  set "NODE_EXE=node"
)

echo Checking update config and environment...
"%NODE_EXE%" "scripts\update.mjs"
echo.
pause

