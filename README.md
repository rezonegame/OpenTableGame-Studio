# OpenCard 0.6.1 · 跨平台便携版

请先看 [跨平台使用说明](docs/跨平台使用.md)。包根目录提供 Windows、macOS、Linux 启动和更新入口，支持 x64、ARM64。GitHub 源码仓库不带运行时。使用 Node 24 时可直接运行 node server/server.mjs，再打开 http://127.0.0.1:1420 。

## 快速操作

单击顶部搜索框，或在编辑输入区外按 Ctrl + K（macOS 用 ⌘ + K）。输入项目名、文件名或命令，多个关键词用空格隔开。按上下方向键选择，回车打开，Esc 关闭。搜索使用当前工作台的文件索引，遵循隐藏文件设置。

文件选择器每页显示 60 项，可在列表中按 Page Up / Page Down 翻页。搜索会匹配当前目录的全部页面。打开单个文件时也可以直接双击。

## 构建与验证

在 OneDrive 外的开发副本中进入 app，执行 npm ci 和 npm run build。返回项目根目录运行 node 跨平台打包.mjs --target=all。也可用 win、darwin、linux 或 linux-arm64 等平台名。可用 --cache=路径 指定已校验的官方归档，--offline 只用缓存，--out=目录 选择新的输出路径。不要把开发工作目录作为发行目录。旧的打包便携版.mjs 仍是 Windows x64 专用脚本。

执行 node 测试/跨平台自检.mjs ../发行包/OpenCard-all 检查本机服务、读写、更新包解析和运行时。GitHub Actions 工作流另提供三系统检查。版本管理需要系统 Git，默认 GitHub 更新不需要。以下是原 Windows 版的历史说明，冲突处以新版说明为准。

---

# OpenCard 本地 Web 版

把 OpenCard 桌面版（Vue 3 + Tauri 2）改造成**只用浏览器就能用**的本地应用：
双击 `启动.cmd` 之后打开浏览器就能用，不需要安装桌面程序，不连任何在线服务。

## 一分钟上手

```powershell
# 1. 构建（首次需要联网装依赖；装完就能离线跑）
powershell -ExecutionPolicy Bypass -File .\build.ps1

# 2. 启动
.\启动.cmd
```

启动后浏览器会自动打开 <http://127.0.0.1:1420>。**这就是全部**：没有账号、没有云端、没有 CDN。

> 运行只需要两样东西：`app/dist`（已构建的前端）与 `server/`（零依赖 Node 服务端）。
> `node_modules` 只在构建时需要，可以随时删掉。

> `启动.cmd` 与 `启动-开发模式.cmd` 都是 **CRLF 换行的 UTF-8（无 BOM）**，可被 cmd.exe 直接执行；
> 双击即可，它会自己开一个浏览器窗口到 <http://127.0.0.1:1420>。

## 用地址打开某个文件或项目（`?open=`）

浏览器不参与操作系统的文件关联，所以双击 `.ocdocument` 不会打开 Web 版。
服务端实现了等价的地址入口，地址栏打开即可（**服务运行中**才有意义，因为要读本机绝对路径）：

```
http://127.0.0.1:1420/?open=C:\Users\你的用户名\我的项目\cards\Card 1.ocdocument
```

- 传 `.ocdocument` 文件 → 直接打开这张卡牌（作为「外部」文件，不进项目也能编辑）
- 传 `.ocpack` / `.octemplate` → 导入资源包 / 导入模板
- 传**项目文件夹** → 自动定位该项目的 `.opencard/project.json` 并激活项目
- 路径不存在 → 忽略，应用正常打开，不会塞进打不开的目标

服务端收到后会把地址 302 跳到去掉 `?open=` 的同一个地址，所以刷新页面不会重复打开。
实测记录见 [`docs/实测报告.md`](./docs/实测报告.md) 第四节。

## 它是怎么做出来的

**上游业务代码一行未改。** 前端源码是上游 `上游/opencard/opencard-app/src` 的原样拷贝，
唯一的新增是 `app/src/platform/web/` —— 一层"桌面壳适配层"。
构建时用 Vite alias 把上游对 `@tauri-apps/*` 的依赖全部指向这一层：

| 上游依赖 | 桌面版 | 本地 Web 版 |
|---|---|---|
| `@tauri-apps/api/core` | invoke Rust 命令 / asset 协议 | invoke 本地服务端命令 / `/api/asset/<路径>` |
| `@tauri-apps/plugin-fs` | 原生文件读写 | 本地服务端文件读写（同样的绝对路径语义） |
| `@tauri-apps/plugin-dialog` | 系统原生对话框 | 应用内文件/目录选择器（服务端列目录） |
| `@tauri-apps/plugin-store` | `~/.opencard/*.json` | 同一批文件（仍是磁盘上的 JSON） |
| `@tauri-apps/api/event` | Tauri 事件 | SSE 事件流（目录变化、构建进度） |
| `@tauri-apps/api/path` | 原生路径 API | 本地路径工具 + 服务端环境信息 |
| `@tauri-apps/api/window` | 窗口最小化/最大化/材质 | 全屏可用；最小化/最大化/材质浏览器没有 |
| `@tauri-apps/plugin-updater` | 在线更新 | 刷新即最新，恒为"无可用更新" |

服务端（`server/`）是**零第三方依赖**的 Node 脚本，把 Rust 侧的能力逐条等价实现：

| 原生能力 | Web 版实现 |
|---|---|
| `git2` 内嵌 Git（19 条命令） | 系统 `git` 命令行（`server/lib/git.mjs`） |
| `zip` crate 读写 `.ocpack` | 自写 zip 读写（`server/lib/zip.mjs`），指纹算法与 Rust 逐字节一致 |
| `fontdb` 枚举系统字体 | 自写 TTF/OTF/TTC 解析（`server/lib/fonts.mjs`） |
| `notify` 文件监听 | `fs.watch` + SSE |
| `trash` 回收站 | Windows 回收站 API（PowerShell 调用 VisualBasic） |
| `reqwest` 下载网络资源 | Node 内置 `fetch` |
| `tauri-plugin-dialog` | 应用内选择器 + 服务端目录列举 |
| `tauri-plugin-store` | 直接读写 `~/.opencard/*.json` |

## 绿色可移动版（拷进 U 盘就能用）

```powershell
cd web-app
node 打包便携版.mjs      # 生成 ..\OpenCard-便携版\
```

生成出来是一个自包含文件夹：`程序\`（自带官方 Node，双击 `程序\启动.cmd` 启动）与
`资料库\`（用户全部个人数据，更新时只备份不动它）。不装、不注册、不改 PATH、不联网。
程序 114.4 MB，资料库 0 MB 起。说明见 [`docs/便携版说明.md`](./docs/便携版说明.md)，
实测见 [`docs/实测报告.md`](./docs/实测报告.md) 第六节。

## 目录

```
web-app/
├─ 启动.cmd            # 双击启动（后端 + 自动开浏览器，开发用）
├─ 启动-开发模式.cmd    # 带热更新的开发模式
├─ build.ps1           # 构建前端（依赖装在临时目录，不进 OneDrive）
├─ 打包便携版.mjs       # 生成绿色可移动版成品
├─ 导出公开仓库.mjs     # 导出要发布到 GitHub 的干净目录
├─ app/                # 前端
│  ├─ src/             # 上游源码原样拷贝 + src/platform/web/ 适配层
│  ├─ dist/            # 构建产物（运行时只需要它；公开仓库里提交它）
│  ├─ vite.config.ts   # alias 把 @tauri-apps/* 指向适配层
│  └─ package.json
├─ server/             # 零依赖 Node 服务端
│  ├─ server.mjs       # HTTP 服务、路由、静态资源、SSE
│  ├─ lib/             # git / fonts / zip / ocpack / watcher / native / env
│  └─ resources/       # 内置模板与内置资源包（与上游一致）
├─ scripts/            # 运行时脚本（随程序一起分发）
│  ├─ update.mjs       # 更新脚本：从 remote 拉 app/dist、server 等替换程序
│  ├─ fs-util.mjs      # 手写递归复制/删除（Windows 上 fs.cpSync 会崩）
│  └─ import-legacy-data.mjs
├─ 便携版模板/         # 便携版根目录的固定文件（启动/更新/导入旧数据/更新配置）
├─ docs/
│  ├─ 功能差异清单.md   # 与桌面版逐条对照的差异说明
│  ├─ 实测报告.md       # 真实浏览器逐项实测记录（含未实测项）
│  └─ 便携版说明.md     # 绿色可移动版的用法与目录约定
└─ 测试/
   ├─ 浏览器实测.mjs     # 真实 Chrome 跑一遍主要功能
   ├─ 外部打开实测.mjs   # ?open= 入口逐例实测
   ├─ 便携版实测.mjs     # 便携版全流程实测
   ├─ 便携版校验.mjs     # 落点/打包/更新/资料库移走 四组校验
   ├─ 生成更新夹具.mjs   # 造一个本地 git 仓库当「远程」用（离线自测更新）
   └─ 截图/              # 实测截图与 report.json
```

## 公开仓库（GitHub）

绿色可移动版的程序部分发布在公开仓库 **rezonegame/opencard-portable**：

```powershell
cd web-app
node 导出公开仓库.mjs        # 导出到 ..\发布仓库\opencard-portable
```

仓库根目录的形状就是便携版「程序」目录的形状，所以 U 盘上的 `更新.cmd` 直接 clone 就能用：

| 仓库里的东西 | 更新时怎么处理 |
|---|---|
| `app/dist` | 整体替换程序里的前端产物 |
| `server` | 整体替换本地服务端 |
| `docs`、`scripts` | 整体替换 |
| `启动.cmd` 等根目录固定文件 | 按白名单覆盖 |
| `app/src`、`测试`、`打包便携版.mjs` | 不动（开发用） |
| `资料库`、`runtime` | 仓库里根本没有这两样 |

更新只碰「程序」目录：资料库不动，更新前还会自动备份一份到 `资料库\备份\`；
失败自动回退。详见 [`docs/便携版说明.md`](./docs/便携版说明.md)。

许可：上游 OpenCard 是 Apache-2.0，本仓库保留同样的许可（[LICENSE](./LICENSE)）与
[NOTICE](./NOTICE.md)。


## 数据放在哪

和桌面版**完全一致**，所以两边可以共用同一份设置与项目：

- `~/.opencard/settings.json`、`app-state.json`、`update-state.json`、`feedback-receipts.json`
- `~/.opencard/cache/{snapshots,network,staged}`
- 项目文件夹 = 普通文件夹，里面有 `.opencard/` 与 `.git/`

## 已知限制

见 [`docs/功能差异清单.md`](./docs/功能差异清单.md)。
