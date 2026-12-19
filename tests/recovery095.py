"""Corrupted draft and mixed history, new-user entry, lock, copy and archive preview."""
from pathlib import Path
from playwright.sync_api import sync_playwright,expect
import json,sys,uuid

root=Path(__file__).resolve().parents[1]
out=root/"output/playwright/endurance"
out.mkdir(exist_ok=True,parents=True)
broken=str(uuid.uuid4())
ident="雪原备份-"+broken[:8]
def history():
    d=json.loads((root/"examples/frost-rail.json").read_bytes())
    d.update(id=broken,title=ident,tool=2)
    row=dict(at=1000000,locked=True,label="印刷前",data=json.dumps(d,ensure_ascii=False))
    return [None,dict(row,data="{"),dict(row,data=json.dumps(dict(d,id=str(uuid.uuid4())))),row]

def check(p,tag):
    errors=[]
    p.on("pageerror",lambda e:errors.append(str(e)))
    p.set_default_timeout(10000)
    p.locator(".damageBox p").filter(has_text=broken).get_by_role("button").click()
    dialog=p.locator(".historyRecovery")
    expect(dialog).to_contain_text("已跳过 1")
    restore=dialog.get_by_role("button",name="打开恢复副本")
    expect(restore).to_be_disabled()
    select=dialog.get_by_label("选择历史版本")
    select.select_option(index=1)
    expect(restore).to_be_disabled()
    select.select_option(index=2)
    expect(dialog).to_contain_text(ident)
    p.screenshot(path=out/(tag+"-recovery.png"))
    restore.click()
    expect(p.locator(".name")).to_have_value(ident+" · 恢复副本")
    expect(p.locator("header .status")).to_contain_text("已自动保存")
    p.reload()
    p.locator(".resumeDraft").click()
    expect(p.locator(".name")).to_have_value(ident+" · 恢复副本")
    assert not errors,errors
    print(tag,"PASS malformed record + truncated + foreign rejected, valid copy recovered and reopened",flush=True)

if __name__=="__main__":
    html=(Path(sys.argv[1]) if len(sys.argv)>1 else root/"portable/index.html").resolve().as_uri()
    with sync_playwright() as pw:
        b=pw.chromium.launch(channel="msedge",headless=True)
        p=b.new_page(offline=True,viewport=dict(width=390,height=844),is_mobile=True,has_touch=True)
        p.set_default_timeout(9000)
        p.goto(html)
        p.locator(".beginPath").wait_for()
        p.screenshot(path=out/"first.png")
        p.locator(".beginPath button").tap()
        expect(p.locator(".coach")).to_contain_text("写想法")
        p.locator(".memo b").first.tap()
        p.get_by_label("便签标题",exact=True).fill("修建驿站")
        p.get_by_label("便签正文",exact=True).fill("获得两份物资")
        p.keyboard.press("Control+s")
        expect(p.locator(".status").first).to_contain_text("已自动保存")
        p.reload()
        p.locator(".resumeDraft").tap()
        expect(p.locator(".memo").first).to_contain_text("修建驿站")
        p.set_viewport_size(dict(width=1240,height=810))
        p.get_by_label("版本历史",exact=True).first.click()
        m=p.locator(".manager")
        m.get_by_placeholder("版本名称（可选）").fill("第一轮")
        m.get_by_role("button",name="保存并锁定").click()
        m.locator(".cmd").filter(has_text="第一轮").click()
        m.get_by_role("button",name="作为独立副本打开").click()
        expect(p.locator(".name")).to_have_value("练习 · 做出第一张卡 · 历史副本")
        p.get_by_label("OpenTableGame Studio",exact=True).click()
        p.get_by_role("button",name="备份与恢复",exact=True).click()
        with p.expect_download() as dl:p.get_by_role("button",name="导出整库备份").click()
        raw=dl.value.path().read_bytes()
        assert len(json.loads(raw)["rows"])==2
        p.locator("dialog[open]").get_by_role("button",name="关闭").click()
        p.locator(".intro input[type=file]").set_input_files(dict(name="previous.json",mimeType="application/json",buffer=raw))
        p.get_by_role("button",name="恢复为副本").wait_for()
        p.locator("dialog[open]").get_by_role("button",name="关闭").click()
        expect(p.locator(".launch button.row")).to_have_count(2)
        print("PASS beginner, save/reopen, locked copy and archive preview without import",flush=True)
        p=b.new_page(offline=True,viewport=dict(width=360,height=740),is_mobile=True,has_touch=True)
        p.goto(html)
        p.evaluate("""async ([id,list])=>{
          localStorage['otgs.v1:'+id]='{"bad"';
          await new Promise((res,rej)=>{
            const r=indexedDB.open('otgs.history',1);
            r.onupgradeneeded=()=>r.result.createObjectStore('versions');
            r.onsuccess=()=>{const db=r.result,tx=db.transaction('versions','readwrite');
              tx.objectStore('versions').put(list,id);
              tx.oncomplete=()=>{db.close();res()};tx.onabort=()=>rej(tx.error)};
          });
        }""",[broken,history()])
        p.reload()
        check(p,"html")
        assert p.evaluate("id=>localStorage['otgs.v1:'+id]",broken)=='{"bad"'
        p=b.new_page(offline=True,viewport=dict(width=1280,height=800))
        p.set_default_timeout(9000)
        p.goto(html)
        # Simulate a veteran designer with many small independent drafts.
        p.evaluate("""d=>{
            for(let i=0;i<240;i++){
                d.id=crypto.randomUUID(); d.title="冬季样机 "+i;d.date=i;d.tool=2
                localStorage.setItem("otgs.v1:"+d.id,JSON.stringify(d))
            }
        }""",json.loads((root/"examples/frost-rail.json").read_bytes()))
        p.reload()
        expect(p.locator(".launch .row")).to_have_count(24)
        p.get_by_label("查找本地文档").fill("冬季样机 219")
        expect(p.locator(".launch .row")).to_have_count(1)
        p.locator(".launch .row").first.click()
        title=p.locator(".name")
        for i in range(10):
            title.fill("修订方案 "+str(i))
            p.keyboard.press("Control+s")
            p.get_by_label("新建或打开文档").click()
            p.get_by_label("查找本地文档").fill("冬季样机 "+str(220+i))
            p.locator(".launch .row").first.click()
        expect(p.locator(".tabStrip > div")).to_have_count(11)
        expect(p.locator("header .status")).to_contain_text("已自动保存")
        p.evaluate("""()=>{const write=Storage.prototype.setItem;window.writes=0;
          Storage.prototype.setItem=function(k,v){
            if(k.startsWith("otgs.v1:"))window.writes++;
            return write.call(this,k,v)
          }}""")
        for _ in range(110):p.locator(".tabStrip button[aria-current]").press("ArrowRight")
        assert p.evaluate("window.writes")==0
        p.locator(".tabStrip button[aria-current]").press("Home")
        expect(title).to_have_value("修订方案 0")
        p.get_by_role("button",name="撤销",exact=True).first.click()
        expect(title).to_have_value("冬季样机 219")
        p.get_by_role("button",name="重做",exact=True).first.click()
        expect(title).to_have_value("修订方案 0")
        print("PASS 240 drafts, 11 tabs, 110 read-only switches with 0 draft writes, undo/redo",flush=True)
        b.close()
