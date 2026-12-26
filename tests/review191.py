"""Touch workflow sanity checks for both offline builds and the shared document tools."""
from playwright.sync_api import sync_playwright, expect
import json
import os
from pathlib import Path
from urllib.parse import urlsplit
from audit115 import MEASURE, ROOT

OUT = ROOT / "output" / "release191"
OUT.mkdir(exist_ok=True, parents=True)

def exercise(browser, portable):
    tag = "portable" if portable else "desktop"
    page = browser.new_page(viewport={"width":360, "height":812}, has_touch=True)
    page.set_default_timeout(25000)
    errors = []
    page.on("pageerror", lambda e: errors.append(str(e)))

    def serve(route):
        url = urlsplit(route.request.url)
        if not portable and url.netloc == "localhost":
            path = (ROOT / "dist" / url.path.lstrip("/")).resolve()
            assert ROOT / "dist" in path.parents
            route.fulfill(path=path)
        elif url.scheme in ("file", "data", "blob"):
            route.continue_()
        else:
            errors.append(route.request.url)
            route.abort()

    def button(name):
        return page.get_by_role("button", name=name, exact=True)

    def field(name):
        return page.get_by_label(name,exact=True)

    def shot(name):
        page.screenshot(path=OUT / (tag+"-"+name+".png"))

    try:
        page.route("**/*",serve)
        page.context.set_offline(portable)
        page.goto((Path(os.environ.get('STUDIO_HTML',ROOT / 'portable/index.html')).resolve()).as_uri() if portable else "http://localhost/index.html")

        def download(name,p=page):
            with p.expect_download(timeout=45000) as job:
                p.get_by_role("button",name=name,exact=True).first.click()
            return job.value.path().read_bytes()

        def export():
            return json.loads(download("导出 JSON"))

        def tap(s):
            button(s).tap()
        tap("示例 · 雪线远征")
        page.locator(".seq").wait_for()
        tap("切换组件")
        page.locator("dialog[open] .directory").get_by_text("规则书",exact=True).first.tap()
        editor=field("规则正文")
        editor.wait_for()
        expect(page.locator(".ruleShortcuts")).not_to_have_attribute("open","")
        initial=editor.input_value()
        assert editor.bounding_box()["y"] < 500,editor.bounding_box()
        shot("rules")
        editor.fill(initial+"\n遇到大雪时绕行。")
        page.wait_for_function("document.querySelector('.status').innerText.includes('已自动保存')")
        tap("更多")
        tap("切换极简模式")
        expect(editor).to_have_value(initial+"\n遇到大雪时绕行。")
        tap("更多")
        expect(page.locator(".toolMenu")).to_contain_text("已自动保存")
        for w in (320,360,768):
            page.set_viewport_size(dict(width=w,height=812))
            page.evaluate("new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)))")
            shot("tools-"+str(w))
            q=MEASURE.replace("querySelectorAll(q)","querySelectorAll('dialog.toolMenu :is('+q+')')").replace("'html','.docTabs','.workspace','main'","'html','.toolMenu','.toolGrid'")
            audit=page.evaluate(q,44)
            for k in ("clipped","blocked","overflow","small"):
                assert not audit[k], (w,k,audit[k][:5])
        page.set_viewport_size(dict(width=360,height=812))
        tap("撤销")
        expect(editor).to_have_value(initial)
        page.wait_for_function("document.querySelector('.status').innerText.includes('已自动保存')")
        tap("更多")
        tap("重做")
        expect(editor).to_have_value(initial+"\n遇到大雪时绕行。")
        tap("更多")
        tap("保存草稿")
        tap("更多")
        doc=export()
        assert doc["rules"]==initial+"\n遇到大雪时绕行。"
        page.locator(".notice button").first.click()
        tap("更多")
        tap("游戏家族")
        expect(page.locator("dialog.familyDesk")).to_be_visible()
        tap("关闭游戏家族")
        tap("更多")
        tap("切换标准模式")
        page.locator(".ruleShortcuts summary").tap()
        expect(page.locator(".ruleInsert")).to_be_visible()
        page.set_viewport_size(dict(width=1366,height=812))
        field("插入卡牌文字副本").select_option(index=1)
        assert editor.input_value()!=doc["rules"]
        assert not errors,errors
        print(tag,"rule tools, More menu, cross-mode undo-redo, export, family and return OK",flush=True)
    except Exception:
        print(errors,flush=True)
        shot("failure")
        raise
    finally:
        page.close()
if __name__=="__main__":
    with sync_playwright() as pw:
        browser=pw.chromium.launch(channel="msedge",headless=True)
        if not os.environ.get("STUDIO_HTML"):
            exercise(browser,False)
        exercise(browser,True)
        browser.close()
