const repo = "rezonegame/OpenTableGame-Studio";
export const assetName = "Studio-Portable.html";

export function endpoints(channel: string) {
  if (!["nightly", "beta", "stable"].includes(channel))
    throw Error("Unknown channel");
  const tag = "studio-" + channel;
  const releases = "https://github.com/" + repo + "/releases";
  return {
    tag,
    api: "https://api.github.com/repos/" + repo + "/releases/tags/" + tag,
    page: releases + "/tag/" + tag,
    download: releases + "/download/" + tag + "/" + assetName,
  };
}

export function readRelease(
  data: unknown,
  channel: string,
  build: number,
  version: string,
) {
  const urls = endpoints(channel);
  const release = data as {
    draft: boolean;
    tag_name: string;
    name: string;
    body: string;
    assets: unknown[];
  };
  const invalid = Error("无法确认便携版信息，请查看发布页。");
  if (
    !release ||
    release.draft !== false ||
    release.tag_name !== urls.tag ||
    typeof release.name !== "string" ||
    !Array.isArray(release.assets)
  )
    throw invalid;
  const latest = Number(/· build (\d+)$/.exec(release.name)?.[1]);
  if (!Number.isSafeInteger(latest) || latest <= 0) throw invalid;
  const asset = release.assets.find((a: any) => a?.name === assetName) as
    | { size: number; browser_download_url: string }
    | undefined;
  if (!asset) throw Error("此通道暂未提供单文件便携版。");
  if (
    asset.browser_download_url !== urls.download ||
    !Number.isSafeInteger(asset.size) ||
    asset.size <= 0
  )
    throw invalid;
  const notes =
    typeof release.body === "string"
      ? release.body.split("## 更新说明").at(-1)!.trim()
      : "";
  const next = /^(\d+\.\d+\.\d+)\b/.exec(notes)?.[1];
  if (build > 0) {
    if (latest <= build) return null;
  } else {
    // Local builds have no Actions run number.
    if (!next) throw invalid;
    const current = version.split(".").map(Number);
    const delta = next
      .split(".")
      .map((n, i) => Number(n) - current[i])
      .find((v) => v !== 0);
    if (!delta || delta < 0) return null;
  }
  return {
    build: latest,
    version: next,
    size: asset.size,
    notes: notes.slice(0, 3000),
  };
}

export async function checkPortable(
  channel: string,
  build: number,
  version: string,
) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 12000);
  try {
    const response = await fetch(endpoints(channel).api, {
      signal: controller.signal,
      credentials: "omit",
      referrerPolicy: "no-referrer",
      cache: "no-store",
    });
    if (response.status === 404) throw Error("此通道尚未发布。");
    if (response.status === 403 || response.status === 429)
      throw Error("GitHub 暂时限制了检查频率，请稍后重试。");
    if (!response.ok) throw Error("GitHub 暂不可用，请稍后重试。");
    return readRelease(await response.json(), channel, build, version);
  } finally {
    clearTimeout(timer);
  }
}
