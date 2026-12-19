"""Offline release audit. Can also run against the Windows WebView."""
import json,sys,time
from pathlib import Path
from playwright.sync_api import sync_playwright,expect
from studio096 import actions
from endurance import ident,sample,check as stress
root=Path(__file__).resolve().parents[1]
out=root/"output/playwright/studio-099"
out.mkdir(parents=True,exist_ok=True)

def check(p,tag):
    p.set_default_timeout(25000)
    errors=[]
    p.on('pageerror',lambda e:errors.append(str(e)))
    def hit(el):el.tap() if tag=="phone" else el.click()
    def button(t):return p.get_by_role("button",name=t,exact=True).first
    def shot(t):p.screenshot(path=out/(tag+"-"+t+".png"))
    def go(t):
        p.keyboard.press("Control+k")
        p.locator(".manager input[type=search]").fill(t)
        p.locator(".manager .cmd").first.click()
        expect(p.locator("nav button[aria-current]")).to_have_attribute("aria-label",t)
    try:
        d=json.loads((root/"examples/frost-rail.json").read_bytes())
        d.update(title=ident)
        p.locator(".intro input[type=file]").set_input_files(dict(name="audit.json",mimeType="application/json",buffer=json.dumps(d).encode()))
        for i,(tool,name) in enumerate(actions):
            if i:go(tool)
            el=p.locator('[data-studio="'+name+'"]').first
            el.wait_for(state="attached")
            hit(button("本页操作"))
            menu=p.locator(".manager[open]")
            expect(menu.locator(".nextTool")).to_be_visible()
            assert menu.evaluate("e=>e.scrollWidth<=e.clientWidth+1"),tool
            if i in (0,4,11):shot(str(i))
            search=menu.locator("input[type=search]")
            search.fill(name)
            if tag=="phone":hit(button("定位控件 "+name))
            else:search.press("Shift+Enter")
            expect(menu).to_have_count(0)
            expect(el).to_be_visible()
            expect(el).to_be_focused()
            assert el.evaluate("e=>e.getBoundingClientRect().bottom>0 && e.getBoundingClientRect().top<innerHeight"),tool
            assert p.evaluate("document.documentElement.scrollWidth<=innerWidth+1"),tool
            if i==1:expect(p.locator(".playing")).to_have_count(5)
            if i==4:shot("target")
            print(tag,tool,"PASS",name,flush=True)
        hit(button("本页操作"))
        hit(p.locator(".nextTool"))
        expect(p.locator("nav button[aria-current]")).to_have_attribute("aria-label","试玩记录")
        expect(p.locator(".name")).to_have_value(ident)
        assert not errors,errors
    except Exception:
        shot("issue")
        raise

def batches(p):
    import fitz
    p.set_default_timeout(60000)
    p.on("dialog",lambda d:d.accept())
    def hit(t):p.get_by_role("button",name=t,exact=True).first.click()
    def export(label,path):
        with p.expect_download(timeout=120000) as dl:hit(label)
        dl.value.save_as(out/path)
        p.locator(".notice button").first.click()
    d=sample()
    p.locator(".intro input[type=file]").set_input_files(dict(name="isles.json",mimeType="application/json",buffer=json.dumps(d).encode()))
    sel=p.get_by_label("选择卡牌批次",exact=True)
    expect(sel.locator("option")).to_have_count(21)
    expect(p.get_by_role("button",name="全部 PDF · 仅卡牌")).to_be_disabled()
    sel.select_option(index=20)
    expect(p.locator(".lots")).to_contain_text("170 张")
    start=time.perf_counter()
    export("导出第 21 批 PDF","lot21.pdf")
    with fitz.open(out/"lot21.pdf") as pdf:
        assert sum(len(page.get_image_info()) for page in pdf)==170
        print("PASS 170 cards",len(pdf),"pages",round(time.perf_counter()-start,2),"sec",flush=True)
    hit("确认最近卡牌批次")
    expect(p.get_by_role("button",name="仅补打 3858 张")).to_be_visible()
    hit("按待制作分批")
    expect(sel.locator("option")).to_have_count(20)
    export("导出 JSON","lot21.json")
    saved=json.loads((out/"lot21.json").read_bytes())
    assert len(saved["runs"][0]["rows"])==85
    assert len(saved["made"])==85
    assert saved["runs"][0]["done"]
    p.reload()
    p.locator(".resumeDraft").click()
    expect(p.get_by_role("button",name="仅补打 3858 张")).to_be_visible()
    assert p.locator("main button.row").count()<65
    print("PASS 2005 variants / 4028 copies, 21 files planned, 1 confirmed, reopen 3858 missing")

if __name__=="__main__":
    path=Path(sys.argv[1] if len(sys.argv)>1 else "portable/index.html").resolve().as_uri()
    with sync_playwright() as pw:
        b=pw.chromium.launch(channel="msedge",headless=True)
        for tag,w in [("desktop",1280),("phone",360)]:
            p=b.new_page(offline=True,viewport=dict(width=w,height=820),has_touch=w<500,is_mobile=w<500)
            p.goto(path)
            check(p,tag)
            p.close()
        p=b.new_page(offline=True,viewport=dict(width=1280,height=820))
        p.goto(path)
        batches(p)
        p.close()
        b.close()