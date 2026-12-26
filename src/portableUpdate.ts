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
    prerelease?: boolean;
    tag_name: string;
    name: string;
    body: string;
    assets: unknown[];
  };
  const invalid = Error("无法确认便携版信息，请查看发布页。");
  if (
    !release ||
    release.draft !== false ||
    (channel === "stable" && release.prerelease === true) ||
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
  const next = notes.split(/\s+/,1)[0];
  const order = releaseOrder(next,version);
  if(order===undefined || (channel==="stable" && next.includes("-")))throw invalid;
  if(order<0 || (order===0 && (!build || latest<=build)))return null;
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

// Match the published Studio version formats. Never drop a pre-release suffix.
export function releaseOrder(candidate:string,installed:string){
  const parse=(s:string)=>{
    const m=/^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)(?:-(alpha|beta|rc)\.(0|[1-9]\d*))?$/.exec(s);
    if(!m)return;
    const fields=[Number(m[1]),Number(m[2]),Number(m[3]),
      ["alpha","beta","rc",undefined].indexOf(m[4]),Number(m[5]??0)];
    if(fields.every(Number.isSafeInteger))return fields;
  };
  const a=parse(candidate),b=parse(installed);
  if(!a||!b)return;
  return a.map((x,i)=>x-b[i]).find(n=>n!==0)??0;
}
