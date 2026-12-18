import { readFileSync } from "node:fs";
import { pathToFileURL } from "node:url";

export function releasePage(repo, channel, notes) {
  if (!/^[\w.-]+\/[\w.-]+$/.test(repo)) throw Error("Invalid repository");
  const channels = {
    nightly: "Nightly · 预览版",
    beta: "Beta · 测试版",
    stable: "Stable · 正式版",
  };
  if (!Object.hasOwn(channels, channel)) throw Error("Invalid channel");
  const base = `https://github.com/${repo}/releases/download/studio-${channel}`;
  return `## 下载 OpenTableGame Studio

**${channels[channel]}**　按设备选择一个文件即可。

| 下载 | 适用设备 | 使用方法 |
| --- | --- | --- |
| **[🪟 下载 Windows 版](${base}/Studio-Windows-x64.exe)** | Windows · x64 | 双击运行 \`.exe\` |
| **[🍎 下载 macOS 版](${base}/Studio-macOS-arm64.dmg)** | Mac · Apple 芯片（M 系列） | 打开 \`.dmg\`，将应用拖到“应用程序” |
| **[🐧 下载 Linux 版](${base}/Studio-Linux-x64.AppImage)** | Linux · x86_64 | 为 \`.AppImage\` 添加执行权限后运行 |
| **[🌐 下载单文件便携版](${base}/Studio-Portable.html)** | Windows、macOS、Linux | 保存 HTML，用浏览器打开，无需安装 |

桌面版可在「版本与更新」中升级。便携版从 0.6.2 起支持检查更新。更换 HTML 前请先导出草稿，浏览器可能按文件路径分别保存数据。

<details>
<summary>离线更新和其他文件</summary>

桌面版离线更新时，请下载对应平台的 \`.otgs\` 文件，在「版本与更新」中点击「导入离线包」。在线检查更新时，软件会自动读取 \`.signed\` 签名信息，无需单独下载。Source code 提供项目源代码。

</details>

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
