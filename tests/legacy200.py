"""Manual offline RC1 archive regression, independent of the usual build/test pipeline.

python -X utf8 tests/legacy200.py [current.html] [archived-rc1.html]
Requires the RC1 git object, Node 24, tar, Playwright and Edge. The two sessions
have isolated storage and share only a real archive downloaded from RC1.
"""
import hashlib
import json
from pathlib import Path
import subprocess
import sys
import tempfile
from playwright.sync_api import expect, sync_playwright

ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / "output/release200/legacy"
RC1 = "79955fda1a740347dd761b311585b9985f12a1f3"
# Digest recorded by GitHub for the released single HTML (asset 904408141).
DIGEST = "ef0cf1a888ea21ce87362afada03e0581619a47d87410c7c83ff2ce1c508fa61"
OLD = Path(sys.argv[2]).resolve() if len(sys.argv) > 2 else ROOT / "output/release-rc1/Studio-Portable.html"
CURRENT = Path(sys.argv[1]).resolve() if len(sys.argv) > 1 else ROOT / "portable/index.html"

# Create the initial library with the historical constructors and print logic.
# The archive itself is exported and restored exclusively via the two UIs.
SEED = r"""
import { create, piece, validateDraft, manifest } from "./src/model.ts";
import { reference, retain } from "./src/workspace.ts";
import { initial } from "./src/setup.ts";
import { snapshot, complete } from "./src/production.ts";
import { initialLayout, layer } from "./src/layout.ts";
import { baseBack } from "./src/press.ts";
import assert from "node:assert/strict";
const game=create(1), expansion=create(1);
const project={id:crypto.randomUUID(),name:"RC1 远征计划"};
const stock=[{id:crypto.randomUUID(),name:"旧库金币",count:23}];
game.project=expansion.project=project;
game.title="RC1 雪线远征";
game.rules="# 移动\n\n先支付补给，再移动。";
game.setup=initial(6);
game.setup.supplies[0].stockId=stock[0].id;
game.media={snow:"data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII="};
game.press={flip:"long",bleed:2,marks:true};
const p=game.items[0];
Object.assign(p,{title:"雪崩",text:"支付 {价格} 份补给",pile:"天气",price:3,n:2,
    layout:initialLayout(),back:baseBack()});
p.layout.layers.unshift(layer("image","snow"));
const plain=piece("山径","card",320,100,"前进一格");
plain.n=3;
game.items.push(plain);
game.runs=[snapshot(game,"made",false)];
complete(game,game.runs[0]);
const pin=doc=>retain([],{at:Date.now(),label:"首印锁定",locked:true,data:JSON.stringify(validateDraft(doc,true))});
const initialHistory=pin(game);
p.n=4;
plain.n=4;
game.runs.unshift(snapshot(game,"made",true));
assert.deepEqual(manifest(game).map(row=>row.n),[2,1]);
game.plays.push({date:Date.now(),price:2,text:"雪崩首印有两张，下一轮补印两张。"});
expansion.title="RC1 山口扩展";
const ref=reference(game,p.id);
Object.assign(expansion.items[0],{title:ref.title,text:ref.text,reference:ref});
expansion.bindings=[{source:game.id,name:"价格",last:game.price}];
const secondHistory=pin(expansion);
expansion.items[0].text="手工修改，只支付一份补给。";
const rows=[{doc:game,history:initialHistory},{doc:expansion,history:secondHistory}];
for(const r of rows) validateDraft(r.doc,true);
process.stdout.write(JSON.stringify({rows,stock}));
"""

# RC1 records image IDs but not their bytes. Since 1.9.1 the printed copies
# remain in the ledger, but only a matching face reduces the new print queue.
CHECK = r"""
import { readFileSync } from "node:fs";
import assert from "node:assert/strict";
import { parseArchive } from "./src/archive.ts";
import { manifest } from "./src/model.ts";
import { pendingRun } from "./src/production.ts";
const {rows}=parseArchive(readFileSync(process.argv[2],"utf8"));
const {doc}=rows.find(row=>row.doc.title==="RC1 雪线远征");
assert.deepEqual(doc.items.map(p=>doc.made[p.id].n),[2,3]);
assert.deepEqual(pendingRun(doc,"made").rows.map(r=>r.printed),[2,1]);
assert.deepEqual(manifest(doc).map(r=>[r.p.title,r.total,r.n]),[["雪崩",4,4],["山径",4,1]]);
console.log("Post-restore manifest verified. Plain cards need 1 additional copy. Image cards retain the RC1 ledger but require physical verification.");
"""


def seed():
    if not OLD.is_file() or hashlib.sha256(OLD.read_bytes()).hexdigest() != DIGEST:
        raise RuntimeError("Supply the archived RC1 Studio-Portable.html matching asset 904408141.")
    with tempfile.TemporaryDirectory(dir=OUT) as folder:
        data = subprocess.check_output(
            ["git","archive","--format=tar",RC1,"--","src/*.ts","package.json"], cwd=ROOT)
        subprocess.run(["tar","-xf","-","-C",folder],input=data,check=True)
        assert json.loads((Path(folder)/"package.json").read_bytes())["version"]=="1.0.0-rc.1"
        return json.loads(subprocess.check_output(
            ["node","--input-type=module","-"],input=SEED.encode(),cwd=folder))


def download(page, path):
    with page.expect_download() as task:
        page.get_by_role("button",name="导出整库备份",exact=True).click()
    task.value.save_as(path)
    data = json.loads(path.read_bytes())
    assert data["format"]=="otgs.archive/1"
    return data


def archived(page, library, path):
    page.goto(OLD.as_uri())
    page.locator(".tiles").first.wait_for()
    page.evaluate("""async ({rows,stock})=>{
        localStorage.setItem("studio.stock", JSON.stringify(stock));
        for (const {doc} of rows) localStorage.setItem("otgs.v1:"+doc.id, JSON.stringify(doc));
        await new Promise((resolve,reject)=>{
            const op=indexedDB.open("otgs.history",1);
            op.onupgradeneeded=()=>op.result.createObjectStore("versions");
            op.onerror=()=>reject(op.error);
            op.onsuccess=()=>{
                const tx=op.result.transaction("versions","readwrite");
                for (const {doc,history} of rows) tx.objectStore("versions").put(history,doc.id);
                tx.oncomplete=()=>{op.result.close();resolve()};
                tx.onabort=()=>reject(tx.error);
            };
        });
    }""",library)
    page.reload()
    page.locator(".portable-update").click()
    expect(page.locator("dialog[open]")).to_contain_text("1.0.0-rc.1")
    data=download(page,path)
    assert data["personal"]["stock"]==library["stock"]
    assert sorted(data["rows"],key=lambda r:r["doc"]["id"])==sorted(library["rows"],key=lambda r:r["doc"]["id"])
    print("RC1 HTML SHA-256 verified. Real RC1 whole-library export includes linked drafts, two locked revisions and two print runs.",flush=True)
    return data


def restored(page, old, path):
    page.goto(CURRENT.as_uri())
    page.locator(".launchpad .tasks").wait_for()
    button=lambda name:page.get_by_role("button",name=name,exact=True)
    button("版本与更新").click()
    version=page.locator("dialog[open]").inner_text().splitlines()
    page.keyboard.press("Escape")
    existing=dict(old["personal"]["stock"][0],name="本机金币",count=7)
    page.evaluate("s=>localStorage.setItem('studio.stock',JSON.stringify([s]))",existing)
    page.reload()
    messages=[]
    def confirm(dialog):
        messages.append(dialog.message)
        if dialog.type=="confirm" and "添加 2 份草稿副本" in dialog.message:
            dialog.accept()
        else:
            dialog.dismiss()
    page.on("dialog",confirm)
    def select():
        page.locator(".intro input[type=file]").set_input_files(path)
    select()
    modal=page.locator("dialog[open]")
    expect(modal).to_contain_text("2 个历史版本",timeout=25000)
    button("恢复为副本").click()
    expect(modal).to_contain_text("已恢复 2 份草稿",timeout=30000)
    assert len(messages)==1,messages
    page.reload()
    button("备份与恢复").click()
    data=download(page,OUT/"restored.archive.json")
    assert len(data["rows"])==2
    stock=data["personal"]["stock"]
    assert len(stock)==2 and stock[0]==existing and stock[1]["id"]!=existing["id"]
    assert stock[1]["count"]==23 and stock[1]["name"]=="旧库金币"
    original={r["doc"]["title"]:r for r in old["rows"]}
    rows={r["doc"]["title"]:r for r in data["rows"]}
    assert rows.keys()==original.keys()
    ids={original[k]["doc"]["id"]:v["doc"]["id"] for k,v in rows.items()}
    assert len(set(ids.values()))==2 and set(ids).isdisjoint(ids.values())
    projects={r["doc"]["project"]["id"] for r in data["rows"]}
    assert len(projects)==1 and old["rows"][0]["doc"]["project"]["id"] not in projects
    def mapped(doc):
        d=json.loads(json.dumps(doc))
        d["id"]=ids[d["id"]]
        d["project"]["id"]=next(iter(projects))
        for p in d["items"]:
            if "reference" in p:
                ref=p["reference"]
                ref["doc"]=ids[ref["doc"]]
        for b in d.get("bindings",[]):
            b["source"]=ids[b["source"]]
        for s in d.get("setup",{}).get("supplies",[]):
            if "stockId" in s:
                s["stockId"]=stock[1]["id"]
        return d
    for name,row in rows.items():
        before=original[name]
        expected=mapped(before["doc"])
        assert row["doc"]==expected,(name,[k for k in expected.keys()|row["doc"].keys() if row["doc"].get(k)!=expected.get(k)])
        assert len(row["history"])==1
        pin,b=map(lambda r:r["history"][0],[row,before])
        assert pin["locked"] and pin["at"]==b["at"] and pin["label"]==b["label"]
        assert json.loads(pin["data"])==mapped(json.loads(b["data"]))
    page.keyboard.press("Escape")
    select()
    expect(modal).to_contain_text("最近已恢复过这份备份",timeout=20000)
    expect(button("恢复为副本")).to_be_disabled()
    print("Restored, reloaded and re-exported",version[:4],"including all fields, private override, stock collision, locked history, project and references. Duplicate restore blocked.",flush=True)

    page.keyboard.press("Escape")
    page.remove_listener("dialog",confirm)
    if page.locator(".splash h1").filter(has_text="RC1 雪线远征").count():
        page.locator(".resumeDraft").first.click()
    else:
        page.locator(".recentList .row").filter(has_text="RC1 雪线远征").click()
    page.locator(".docTabs").wait_for()
    page.keyboard.press("Control+k")
    page.locator("dialog[open] .directory").get_by_text("制作清单",exact=True).first.click()
    review=page.locator(".legacyStock")
    expect(review).to_contain_text("待确认批次")
    expect(review.locator("button")).to_have_count(0)
    page.locator("#kitRuns > summary").click()
    page.locator("#kitRuns details > summary").filter(has_text="待确认").first.click()
    button("作废").click()
    accept=button("实物一致，沿用 2 张")
    page.once("dialog",lambda d:d.dismiss())
    accept.click()
    expect(button("仅补打 5 张")).to_be_visible()
    review.scroll_into_view_if_needed()
    page.screenshot(path=OUT/"review-stock.png")
    page.once("dialog",lambda d:d.accept())
    accept.click()
    expect(review).to_have_count(0)
    expect(button("仅补打 3 张")).to_be_visible()
    page.locator('.status[data-state="已自动保存"]').wait_for()
    page.reload()
    page.locator(".resumeDraft").first.click()
    expect(button("仅补打 3 张")).to_be_visible()
    print("Legacy art: counted 2 only after confirmation. Remaining 2 image and 1 plain, persisted after restart.",flush=True)

def main():
    OUT.mkdir(parents=True,exist_ok=True)
    source=seed()
    path=OUT/"rc1.archive.json"
    with sync_playwright() as pw:
        browser=pw.chromium.launch(channel="msedge",headless=True)
        try:
            for tag in ["rc1","current"]:
                with browser.new_context(offline=True,viewport={"width":1366,"height":860}) as ctx:
                    p=ctx.new_page()
                    p.set_default_timeout(30000)
                    errors=[]
                    p.on("pageerror",lambda e:errors.append(str(e)))
                    try:
                        if tag=="rc1":
                            data=archived(p,source,path)
                        else:
                            restored(p,data,path)
                        assert not errors,errors
                    except Exception:
                        p.screenshot(path=OUT/(tag+"-failure.png"))
                        print(tag,errors,p.locator("body").inner_text()[:420],flush=True)
                        raise
        finally:
            browser.close()
    subprocess.run(["node","--input-type=module","-",OUT/"restored.archive.json"],
                   input=CHECK.encode(),cwd=ROOT,check=True)


if __name__=="__main__":
    main()
