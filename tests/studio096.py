"""Context commands across all twelve tools, also usable from the native WebView driver."""
from pathlib import Path
from playwright.sync_api import sync_playwright,expect
import json,sys,uuid
root=Path(__file__).resolve().parents[1]
out=root/"output/playwright/studio-096"
out.mkdir(parents=True,exist_ok=True)
ident="巡岛设计-"+uuid.uuid4().hex[:8]
actions=[
 ("构思画板","全览画板"),("卡牌设计","新增卡牌"),("规则书","编辑规则正文"),
 ("设计实验室","骰子分布"),("制作清单","检查印件"),("试玩记录","撰写试玩笔记"),
 ("开局配置","对照开局方案"),("板块与版图","新建板块"),("批量设计","新增行"),
 ("设计方法","引导练习"),("虚拟桌面","适合窗口"),("机制编排","回合推演")]
def check(p,tag):
    p.set_default_timeout(12000)
    errors=[]
    p.on("pageerror",lambda e:errors.append(str(e)))
    p.on("dialog",lambda d:d.accept())
    def shot(n):p.screenshot(path=out/(tag+"-"+n+".png"))
    def hit(el):el.tap() if tag=="phone" else el.click()
    def btn(t):return p.get_by_role("button",name=t,exact=True).first
    def go(t):
        p.keyboard.press("Control+k")
        search=p.locator(".manager input[type=search]")
        search.fill(t)
        p.locator(".manager .cmd").first.click()
        expect(p.locator("nav button[aria-current]")).to_have_attribute("aria-label",t)
    def command(name):
        hit(btn("本页操作"))
        m=p.locator("dialog.manager[open]")
        expect(m.locator(".commandScope button").last).to_have_attribute("aria-pressed","true")
        if name=="回合推演":shot("menu")
        search=m.locator("input[type=search]")
        search.fill(name)
        expect(m.locator(".cmd")).to_have_count(1)
        if tag=="phone":hit(m.locator(".cmd").first)
        else:search.press("Enter")
        expect(m).to_have_count(0)
    try:
        d=json.loads((root/"examples/frost-rail.json").read_bytes())
        d["title"]=ident
        p.locator(".intro input[type=file]").set_input_files(dict(name="islands.json",mimeType="application/json",buffer=json.dumps(d).encode()))
        # Close and reopen within a frame. An asynchronous close event from
        # the previous dialog must not empty the newly opened menu.
        hit(btn("本页操作"))
        p.locator("dialog.manager[open]").evaluate("""el=>{
            el.close()
            window.dispatchEvent(new KeyboardEvent("keydown",{key:"k",ctrlKey:true}))
        }""")
        p.evaluate("()=>new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(()=>done(true))))")
        expect(p.locator(".manager[open] .cmd").first).to_be_visible()
        p.keyboard.press("Escape")
        for i,(tool,name) in enumerate(actions):
            if i:go(tool)
            p.locator('[data-studio="'+name+'"]').first.wait_for(state="attached")
            if i in (1,2,5,11):shot(str(i))
            command(name)
            if i==1:
                expect(p.locator(".playing.active").first).to_contain_text("新卡牌")
                hit(btn("撤销"))
                expect(p.locator(".playing")).to_have_count(5)
                if tag!="phone":
                    p.keyboard.press("Control+d")
                    expect(p.locator(".playing")).to_have_count(6)
                    hit(btn("撤销"))
                    expect(p.locator(".playing")).to_have_count(5)
                    separator=p.get_by_role("separator",name="属性栏宽度")
                    separator.press("Home")
                    expect(separator).to_have_attribute("aria-valuenow","210")
                    separator.press("ArrowLeft")
                    expect(separator).to_have_attribute("aria-valuenow","220")
                    separator.press("Enter")
                    assert not p.evaluate("localStorage.getItem('studio.panel')")
            if i==2:
                expect(p.get_by_label("规则正文",exact=True)).to_be_focused()
                p.keyboard.press("Control+/")
                expect(p.locator(".manager[open] .commandScope")).to_be_visible()
                p.keyboard.press("Escape")
                p.keyboard.press("F4")
                if tag=="phone":
                    expect(p.locator("aside")).to_be_visible()
                    shot("drawer")
                    hit(p.locator(".closeProps"))
                else:
                    expect(p.locator("aside")).to_be_hidden()
                    p.keyboard.press("F4")
                    expect(p.locator("aside")).to_be_visible()
            if i==3:expect(p.locator(".hist").first).to_be_visible()
            if i==4:expect(p.get_by_text("未发现绘制问题",exact=True)).to_be_visible()
            if i==5:
                note=p.get_by_label("试玩笔记",exact=True)
                expect(note).to_be_focused()
                note.fill("采购成本过高")
                note.dispatch_event("keydown",{"key":"Enter","isComposing":True,"ctrlKey":True})
                expect(note).to_have_value("采购成本过高")
                note.press("Control+Enter")
                expect(note).to_have_value("")
                expect(p.locator("main article").first).to_contain_text("采购成本过高")
            if i==6:hit(p.locator("dialog.audit[open]").get_by_role("button",name="关闭",exact=True))
            if i==11:expect(btn("开始推演")).to_be_visible()
            assert p.evaluate("document.documentElement.scrollWidth<=innerWidth+1"),tool
            print(tag,tool,name,"OK",flush=True)
        p.wait_for_timeout(650)
        assert not errors,errors
    except Exception:
        print(tag,"FAIL",errors,p.locator("body").inner_text()[:420],flush=True)
        shot("issue")
        raise
if __name__=="__main__":
    html=Path(sys.argv[1]) if len(sys.argv)>1 else root/"portable/index.html"
    with sync_playwright() as pw:
        b=pw.chromium.launch(channel="msedge",headless=True)
        for width in [1280,360]:
            mobile=width<900
            p=b.new_page(offline=True,has_touch=mobile,is_mobile=mobile,viewport=dict(width=width,height=820))
            p.goto(html.resolve().as_uri())
            check(p,"phone" if mobile else "desktop")
            p.close()
        b.close()
