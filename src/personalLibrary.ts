import { invoke } from "@tauri-apps/api/core";
import { desktop } from "./io";
import { localStorage } from "./storage";
import { validEntries, type Entry } from "./asset";

const key="otgs.personal.v1";

async function read(): Promise<string> {
  return desktop ? await invoke<string>("read_library") : localStorage.getItem(key) ?? "[]";
}

// Capture the exact value, including legacy whitespace, for the next guarded write.
export async function openLibrary() {
  const raw=await read();
  const entries:unknown=JSON.parse(raw);
  if(!validEntries(entries)) throw Error("个人资料库格式有误。已停止写入，请先保留备份。");
  return {raw,entries};
}

export async function writeLibrary(previous:string, entries:Entry[]) {
  if(!validEntries(entries)) throw Error("资料校验失败，未写入个人库。");
  const data=JSON.stringify(entries);
  if(desktop) await invoke("write_library",{data,expected:previous});
  else {
    function commit() {
      if((localStorage.getItem(key) ?? "[]")!==previous)
        throw Error("个人库已在其他窗口更改，请重新打开后再试。");
      localStorage.setItem(key,data);
    }
    if(navigator.locks?.request) await navigator.locks.request(localStorage.name(key),commit);
    else commit();
  }
  return data;
}
