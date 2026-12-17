# OpenTableGame Studio

以下内容为 OpenCard 0.6.1 的历史归属说明，对应归档分支 archive/opencard-0.6.1。Studio 使用独立的代码和资源目录。

# NOTICE

本仓库（OpenCard 本地 Web 版 / opencard-portable）是 **OpenCard** 的 Web 化改造版本。

## 上游作品

- 作品名称：OpenCard
- 上游仓库：https://github.com/OpenC4rd/OpenCard
- 版权与许可：**Apache License 2.0**（完整许可证见本仓库 LICENSE，与上游逐字节一致）
- 本仓库使用的上游快照：`aeabf58`（OpenCard v0.5.0）

本仓库包含上游前端业务源码（`app/src` 中除 `app/src/platform/web/` 以外的部分为上游原样拷贝）、
上游的内置资源包与模板（`server/resources`），以及上游的界面文案与图标资源。

## 本仓库新增/改造的部分

以下内容为本仓库新增的上游之外代码，仍按 Apache-2.0 发布：

- `app/src/platform/web/`：桌面壳（Tauri）适配层，把 `@tauri-apps/*` 的原生调用换成浏览器可用的等价实现；
- `server/`：零第三方依赖的本地 Node 服务端，等价实现上游 Rust 侧的 Git / zip / 字体枚举 / 文件监听 / 回收站等能力；
- `scripts/`：运行时脚本（更新、文件工具、旧数据导入）；
- `打包便携版.mjs`、`build.ps1`、`导出公开仓库.mjs`：构建与打包脚本；
- `docs/`、`测试/`：文档与实测脚本。

## 上游仓库未被改动

上游仓库 `上游/opencard` 在本次工作中保持零改动（HEAD `aeabf58`，git status --porcelain 为空），
本仓库只携带改造所需的源码副本，不包含上游的完整仓库内容。

## 商标与致谢

- 「OpenCard」名称与相关素材归原作者所有；本仓库为非官方的本地 Web 版实验性改造。
- 字体资源 JetBrains Mono 遵循 SIL Open Font License 1.1（见 `app/src/assets/fonts/JetBrainsMono-OFL.txt`）。
