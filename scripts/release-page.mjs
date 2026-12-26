import { readFileSync } from "node:fs";
import { pathToFileURL } from "node:url";

export function releasePage(repo, channel, notes) {
  if (!/^[\w.-]+\/[\w.-]+$/.test(repo)) throw Error("Invalid repository");
  const channels = {
    nightly: "1.x 升级入口",
    beta: "Beta · 测试版",
    stable: "Stable · 正式版",
  };
  if (!Object.hasOwn(channels, channel)) throw Error("Invalid channel");
  const base = `https://github.com/${repo}/releases/download/studio-${channel}`;
  return `## 下载 OpenTableGame Studio

**${channels[channel]}**　按设备选择一个文件即可。

| 下载 | 适用设备 | 使用方法 |
| --- | --- | --- |
| **[🪟 下载 Windows 版](${base}/Studio-Windows-x64.exe)** | Windows · x64 | 需要 WebView2，双击运行 \`.exe\` |
| **[🌐 下载单文件便携版](${base}/Studio-Portable.html)** | 电脑、平板、手机 | 保存 HTML，用支持本地网页的浏览器打开 |

两版共用设计组件、JSON 文档、项目包和整库备份。换设备时可从启动台「备份与恢复」迁移。

升级前请在「备份与恢复」导出整库。旧通道保留为 1.9.2 升级入口，也可以直接下载本页正式版。Windows 用户在「版本与更新」选择 Stable 即可检查正式版。更换 HTML 前保留旧文件副本，浏览器可能按文件路径分别保存数据。

<details>
<summary>离线更新和其他文件</summary>

桌面版离线更新时，请下载对应平台的 \`.otgs\` 文件，在「版本与更新」中点击「导入离线包」。在线检查更新时，软件会自动读取 \`.signed\` 签名信息，无需单独下载。Source code 提供项目源代码。

</details>

[macOS 与 Linux 原生版归档 · 0.6.2](https://github.com/${repo}/releases/tag/studio-native-v0.6.2)

## 更新说明

${notes.trim()}
`;
}

if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(process.argv[1]).href
) {
  process.stdout.write(
    releasePage(
      process.env.GITHUB_REPOSITORY,
      process.env.STUDIO_CHANNEL,
      readFileSync("RELEASE.md", "utf8"),
    ),
  );
}
