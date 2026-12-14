# OpenCard 本地 Web 版 · 前端构建
#
# 依赖装在临时目录里构建，避免把 node_modules 放进 OneDrive 同步。
# 构建产物（app/dist）会复制回本目录，运行 Web 版只需要它 + server/，不需要 node_modules。
#
# 用法：
#   powershell -ExecutionPolicy Bypass -File .\build.ps1

$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $MyInvocation.MyCommand.Path
$source = Join-Path $root 'app'
$work = Join-Path $env:LOCALAPPDATA 'Temp\opencard-web-build'

Write-Host '[1/4] 准备构建目录：' $work
if (Test-Path $work) { Remove-Item -LiteralPath $work -Recurse -Force }
New-Item -ItemType Directory -Force -Path $work | Out-Null

robocopy $source $work /E /XD node_modules dist /NFL /NDL /NJH /NJS /NP | Out-Null
if ($LASTEXITCODE -ge 8) { throw '复制源码到构建目录失败' }

Write-Host '[2/4] 安装依赖（首次较慢，之后有缓存）'
Push-Location $work
try {
  npm ci --no-audit --no-fund
    if ($LASTEXITCODE -ne 0) { throw '依赖安装失败' }
  Write-Host '[3/4] 构建（类型检查 + 打包）'
  npm run build
    if ($LASTEXITCODE -ne 0) { throw '前端构建失败，保留原有产物' }
} finally {
  Pop-Location
}

Write-Host '[4/4] 复制构建产物到 app/dist'
$dist = Join-Path $source 'dist'
if (Test-Path $dist) { Remove-Item -LiteralPath $dist -Recurse -Force }
New-Item -ItemType Directory -Force -Path $dist | Out-Null
robocopy (Join-Path $work 'dist') $dist /E /NFL /NDL /NJH /NJS /NP | Out-Null
if ($LASTEXITCODE -ge 8) { throw '复制构建产物失败' }

Write-Host '构建完成。启动：双击 启动.cmd' -ForegroundColor Green
