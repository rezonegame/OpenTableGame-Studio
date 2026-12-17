# OpenTableGame Studio

本地优先的桌游设计工作台。当前是 **0.1.0 开发预览**，提供从一张便签、一次数值调整到第一份纸样的最小可用流程。无需账号、在线服务或 AI。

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
