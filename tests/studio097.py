"""Offline design, quantity overrides and real shared-storage conflicts."""
from pathlib import Path
from playwright.sync_api import sync_playwright, expect
import sys,json,uuid
root=Path(__file__).resolve().parents[1]
out=root/"output/playwright/studio-097"
out.mkdir(parents=True,exist_ok=True)
ident="远洋邮路-"+uuid.uuid4().hex[:8]

def check(p,tag):
    p.set_default_timeout(10000)
    errors=[]
    p.on("pageerror",lambda e:errors.append(str(e)))
    def hit(name):p.get_by_role("button",name=name,exact=True).first.click()
    def field(name):return p.get_by_label(name,exact=True)
    def setnum(name,n):
        el=field(name)
        el.fill(str(n))
        el.press("Tab")
    def go(name):
        p.keyboard.press("Control+k")
        p.locator(".manager input[type=search]").fill(name)
        p.locator(".manager .cmd").first.click()
    d=json.loads((root/"examples/frost-rail.json").read_bytes())
    d.update(title=ident,variables=[*d.get("variables",[]),dict(name="补给量",value=3)],tool=1)
    p.locator(".intro input[type=file]").set_input_files(dict(name="supply.json",mimeType="application/json",buffer=json.dumps(d).encode()))
    expect(p.locator(".name")).to_have_value(ident)
    if tag=="phone":p.keyboard.press("F4")
    p.get_by_text("绑定制作张数",exact=True).click()
    field("张数公式").fill("补给量*2")
    hit("应用张数公式")
    expect(field("制作数量")).to_have_value("6")
    setnum("制作数量",8)
    hit("预览变量 补给量")
    field("预览新值").fill("5")
    dialog=p.locator(".vars dialog")
    expect(dialog).to_contain_text("保留单卡例外 8 张")
    hit("取消试改")
    expect(field("补给量")).to_have_value("3")
    hit("恢复张数跟随")
    setnum("补给量",5)
    expect(dialog).to_contain_text("6 → 10 张")
    p.screenshot(path=out/(tag+"-preview.png"))
    field("预览新值").fill("50")
    expect(p.get_by_role("button",name="确认修改变量")).to_be_disabled()
    field("预览新值").fill("5")
    hit("确认修改变量")
    expect(field("制作数量")).to_have_value("10")
    if tag=="phone": hit("完成")
    go("批量设计")
    hit("全选结果")
    p.get_by_text("批量绑定制作张数",exact=True).click()
    field("批量张数公式").fill("补给量+1")
    hit("确认批量绑定")
    expect(field("基础数量").first).to_have_value("10")
    expect(field("基础数量").nth(1)).to_have_value("6")
    p.wait_for_timeout(750)
    assert not errors,errors
    print(tag,"PASS quantity preview, cancel, override, restore, limits and protected batch binding")
    if tag=="win":return
    key=p.evaluate("Object.keys(localStorage).find(k=>k.startsWith('otgs.v1:'))")
    q=p.context.new_page()
    q.goto(p.url)
    q.locator(".resumeDraft").click()
    expect(q.get_by_label("基础数量",exact=True).nth(1)).to_have_value("6")
    q.locator(".name").fill("外部标题")
    q.get_by_label("配件名称",exact=True).first.fill("冷链车")
    q.get_by_label("配件名称",exact=True).first.press("Tab")
    q.wait_for_function("k=>JSON.parse(localStorage[k]).items[0].title==='冷链车'",arg=key)
    p.locator(".name").fill("本地标题")
    p.locator(".saveAlert").click()
    hit("对照两份修改")
    expect(p.locator(".compareList")).to_contain_text("冷链车")
    expect(p.locator(".compareList")).to_contain_text("保留本地")
    q.locator(".name").fill("第二次更新")
    q.wait_for_function("k=>JSON.parse(localStorage[k]).title==='第二次更新'",arg=key)
    hit("合并到新草稿")
    expect(p.locator(".rescue")).to_contain_text("重新对照")
    hit("对照两份修改")
    p.screenshot(path=out/(tag+"-merge.png"))
    hit("合并到新草稿")
    expect(p.locator(".name")).to_have_value("本地标题 · 合并副本")
    expect(field("配件名称").first).to_have_value("冷链车")
    expect(p.locator(".saveAlert")).to_have_count(0)
    q.close()
    p.wait_for_timeout(550)
    p.reload()
    p.locator(".resumeDraft").click()
    expect(p.locator(".name")).to_have_value("本地标题 · 合并副本")
    assert p.evaluate("k=>JSON.parse(localStorage[k]).title",key)=="第二次更新"
    assert p.evaluate("Object.keys(localStorage).filter(k=>k.startsWith('otgs.v1:')).length")==2
    assert not errors,errors
    print(tag,"PASS two windows, recheck on newer write, merge as copy, reopen, original intact")

if __name__=="__main__":
    html=Path(sys.argv[1] if len(sys.argv)>1 else "portable/index.html").resolve()
    with sync_playwright() as pw:
        b=pw.chromium.launch(channel="msedge",headless=True)
        for tag,width in [("desktop",1280),("phone",390)]:
            context=b.new_context(offline=True,viewport=dict(width=width,height=844),has_touch=width<500,is_mobile=width<500)
            page=context.new_page()
            page.goto(html.as_uri())
            try:check(page,tag)
            except Exception:
                page.screenshot(path=out/(tag+"-issue.png"))
                raise
            context.close()
        b.close()