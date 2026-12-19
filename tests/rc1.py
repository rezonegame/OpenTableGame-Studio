"""Offline candidate checks against a local or downloaded portable file."""
from pathlib import Path
import json, sys
from playwright.sync_api import sync_playwright, expect

root = Path(__file__).resolve().parents[1]
url = Path(sys.argv[1] if len(sys.argv)>1 else "portable/index.html").resolve().as_uri()
sample = json.loads((root/"examples/frost-rail.json").read_text(encoding="utf8"))

with sync_playwright() as pw:
    browser = pw.chromium.launch(channel="msedge",headless=True)
    for case in ["archive","denied","damaged"]:
        p = browser.new_page()
        errors = []
        p.on("pageerror",lambda e: errors.append(str(e)))
        p.on("dialog",lambda d:d.accept())
        p.set_default_timeout(10000)
        if case=="denied":
            p.add_init_script("""Object.defineProperty(window,'localStorage',{get(){
                throw new DOMException("Storage denied","SecurityError")}})""")
        p.goto(url)
        p.context.set_offline(True)
        if case=="damaged":
            p.evaluate("""async()=>{
                await new Promise(r=>{const op=indexedDB.open('otgs.large',1)
                    op.onsuccess=()=>{op.result.close();r()}})
                const set=Storage.prototype.setItem
                Storage.prototype.setItem=function(k,v){
                    if(k.startsWith('otgs.v1:'))throw new DOMException("Quota","QuotaExceededError")
                    set.call(this,k,v)
                }
            }""")
        button=lambda name:p.get_by_role("button",name=name,exact=True)
        if case=="archive":
            p.locator(".intro input[type=file]").set_input_files(dict(name="test.json",mimeType="application/json",buffer=json.dumps(sample).encode()))
        else:
            p.locator(".tiles button").first.click()
        title="霜轨 · "+case
        p.locator(".name").fill(title)
        p.keyboard.press("Control+s")
        if case=="archive":
            p.wait_for_function("title=>Object.keys(localStorage).some(k=>k.startsWith('otgs.v1:')&&JSON.parse(localStorage[k]).title===title)",arg=title)
            button("OpenTableGame Studio").click()
            p.evaluate("""()=>new Promise((resolve,reject)=>{
                const op=indexedDB.open('otgs.history',1)
                op.onupgradeneeded=()=>op.result.createObjectStore('versions')
                op.onsuccess=()=>{
                    const tx=op.result.transaction('versions','readwrite')
                    const data=localStorage[Object.keys(localStorage).find(k=>k.startsWith('otgs.v1:'))]
                    tx.objectStore('versions').put([{data,at:Date.now(),locked:true,label:'开局'}],JSON.parse(data).id)
                    tx.oncomplete=()=>{op.result.close();resolve()}
                    tx.onabort=()=>reject(tx.error)
                }
            })""")
            p.locator(".portable-update").click()
            expect(p.locator("dialog[open]")).to_contain_text("1.0.0-rc.1")
            action=button("导出整库备份")
        else:
            p.locator(".saveAlert").click()
            action=button("导出救援副本")
        with p.expect_download() as dl:
            action.click()
        data=json.loads(dl.value.path().read_text(encoding="utf-8-sig"))
        if case=="archive":
            assert data["format"]=="otgs.archive/1"
            row=data["rows"][0]
            assert any(h["locked"] and h["label"]=="开局" for h in row["history"])
            data=row["doc"]
        assert data["title"]==title, data["title"]
        assert not errors, errors
        print(case,"OK")
        p.close()
    browser.close()
