@echo off
setlocal
chcp 65001 >nul
cd /d "%~dp0"
set "CPU=x64"
if /i "%PROCESSOR_ARCHITECTURE%"=="ARM64" set "CPU=arm64"
if /i "%PROCESSOR_ARCHITEW6432%"=="ARM64" set "CPU=arm64"
set "NODE=runtime\win-%CPU%\node.exe"
if not exist "%NODE%" set "NODE=runtime\node.exe"
if not exist "%NODE%" set "NODE=node"
if "%~1"=="update" (
  "%NODE%" scripts\update.mjs
) else if "%~1"=="import" (
  "%NODE%" scripts\import-legacy-data.mjs
) else (
  set "OPENCARD_LAUNCH=1"
  "%NODE%" server\server.mjs
)
if errorlevel 1 (
  pause
  exit /b 1
)
if not "%~1"=="start" pause
