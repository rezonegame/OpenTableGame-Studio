# OpenTableGame Studio

本地优先的桌游设计工作台。当前是 **0.1.1 开发预览**，提供从一张便签、一次数值调整到第一份纸样的最小可用流程。无需账号、在线服务或 AI。

## 试做「雾港集市」

1. 在启动台选择示例。拖动便签、双击空白新增，选择「连线」和另一个对象建立或移除连接。选中便签后可以转成卡牌。
2. 在制作清单导出 A4 PDF。打印时选实际大小，卡面为 63 × 88 毫米，单面每页 9 张。核对实物后再确认制作完成。
3. 在设计实验室把交易价格从 2 改为 3，核对 6 枚金币可交易次数从 3 降至 2。规则和卡牌的 `{价格}` 一同变化。起手概率按不放回抽取计算。
4. 回到清单，只有木材商人需要补打。编辑单张卡的价格会保留特例，也可以恢复共享值。试玩记录保存当时的价格。

## 使用与数据

- 桌面构建见 [Desktop 工作流](https://github.com/rezonegame/OpenTableGame-Studio/actions/workflows/desktop.yml)。选择对应提交的成功任务，下载 Windows NSIS、macOS DMG 或 Linux AppImage。当前未签名，工作流成功只代表打包通过。
- 桌面草稿位于系统应用数据目录下 com.rezonegame.opentablegame/drafts。可导出 JSON 备份，重新导入会创建独立副本并重置制作基准。Markdown 导出会展开价格。
- 单文件预览可在浏览器离线打开，存储依赖浏览器、文件位置和站点数据。切换浏览器、移动文件或清除缓存前请导出 JSON。
- 当前每份草稿包含六个视图，共享一个示例价格变量。只支持基础文本卡牌与单面拼版。完整多文档引用、旧版高级卡牌设计能力、正式版图、完整纸质配件、历史版本、知识包及 AI 接入仍待开发。旧版文件请继续使用归档程序。

## 升级桌面程序

从 0.1.0 过渡时先导出 JSON，把 0.1.1 或更高版本的程序放在独立位置并启动一次。应用标识未变，同一账户的桌面草稿沿用原目录。浏览器版的草稿要先导出再导入。单文件浏览器版继续手动替换。

1. 关闭编辑文档回到启动台，打开「版本与更新」。初始状态不检查网络。勾选启动检查后只查询所选通道，安装仍需确认。
2. Nightly 是 main 分支通过三平台测试和打包后发布的开发构建。Beta 与 Stable 仅在维护者手动发布后可用。切换通道不会降级。比较顺序为应用版本、构建号。
3. 离线环境可从 [Nightly 发布页](https://github.com/rezonegame/OpenTableGame-Studio/releases/tag/studio-nightly) 获取对应系统和架构的 `.otgs` 文件，复制到目标设备后点「导入离线包」。无需复制 `.signed`。离线包只接受兼容且更新的已签名版本。
4. 核对说明和通道，关闭其他 Studio 窗口，确认后等待程序重启。请始终使用原始入口启动，保留它和应用数据。新版本未能在 30 秒内读入草稿并响应时，原程序保留。若新版可用但体验有问题，在同一面板点击「回到上一版本」。
5. 回退只切换程序，保留当前草稿。更新和回退前复制并校验本地草稿，备份在系统本地数据目录的 `com.rezonegame.opentablegame/versions/backups`。Windows 可从 `%LOCALAPPDATA%` 查找，日常桌面草稿位于 `%APPDATA%/com.rezonegame.opentablegame/drafts`。需要恢复时，先备份当前成果再从备份 JSON 导入副本。外部文件请另行备份。

首版更新器只接受文档格式 1。不兼容的格式拒绝升级，尚未实现跨格式迁移。更新签名只验证本工作台发布的内容，不代替 Windows 或 macOS 的系统代码签名。

## 发布与验证

- 自动构建限 main，手动发布需在 main 执行 Desktop 工作流并选择通道。仅所有平台均通过才发布。各通道使用独立的滚动预发布页或正式发布页，构建号对应 Desktop 工作流运行编号。
- 发布作业用仓库密钥 STUDIO_RELEASE_KEY 对平台、说明、版本、大小及 SHA-256 摘要进行 Ed25519 签名。公钥在 src-tauri/update.pub。禁止把私钥放入源码、构建产物或日志。变更公钥需要专门的过渡版本。
- 不要修改旧版 OpenCard 更新配置指向 Studio。程序、知识资料和模板的更新独立规划，目前更新器只负责桌面主程序。

## 开发

使用 Node.js 24。桌面开发另需 Rust 和对应系统的 Tauri 2 构建依赖。

```sh
npm ci
npm test
npm run build
npm run dev
npm run tauri -- dev
npm run tauri -- build
npm run portable
```

最后一条生成 portable/index.html。Windows 已装 Edge、Python Playwright 与 PyMuPDF 时，可运行 `python tests/offline.py` 验证离线编辑、PDF 尺寸、补打与重新打开。

## OpenCard 归档

[0.6.1 离线便携包与校验值](https://github.com/rezonegame/OpenTableGame-Studio/releases/tag/opencard-v0.6.1) · [原始代码](https://github.com/rezonegame/OpenTableGame-Studio/tree/archive/opencard-0.6.1)

旧更新器请勿指向 main。归档发行包已关闭联网更新。保留历史与许可说明。