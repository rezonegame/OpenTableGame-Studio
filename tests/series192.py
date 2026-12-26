"""Same-name expansions across two editions, on desktop and touch screens."""
from playwright.sync_api import sync_playwright, expect
import os
from pathlib import Path
from urllib.parse import urlsplit
from audit115 import ROOT

OUT = ROOT / "output" / "release192"
OUT.mkdir(exist_ok=True, parents=True)

def exercise(browser, portable):
    tag = "portable" if portable else "desktop"
    page = browser.new_page(viewport={"width":1366, "height":812}, has_touch=True)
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

        for file,count in (("harbor.family.json",10),("harbor-1.1.family.json",6)):
            page.locator(".intro input[type=file]").set_input_files(str(ROOT/"docs"/"examples"/file))
            button(f"导入 {count} 份草稿").click()
            expect(button("版本演进")).to_be_visible()
            button("关闭游戏家族").click()

        query=field("查找本地文档")
        query.fill("雾港 风暴季 普通扩展")
        rows=page.locator(".recentList .row")
        expect(rows).to_have_count(2)
        for w in (1366,360,320):
            page.set_viewport_size(dict(width=w,height=812))
            rows.last.scroll_into_view_if_needed()
            expect(rows.locator("em").filter(has_text="1.1")).to_have_count(1)
            expect(rows.locator("em").filter(has_text="1.0")).to_have_count(1)
            assert page.evaluate("document.documentElement.scrollWidth<=innerWidth")
            assert rows.locator("em").evaluate_all("all=>all.every(e=>e.scrollWidth<=e.clientWidth)")
            shot("versions-"+str(w))
        query.fill("雾港 1.0 风暴季 普通扩展")
        expect(rows).to_have_count(1)
        rows.tap()
        page.set_viewport_size(dict(width=1366,height=812))
        expect(page.locator(".tabStrip .selected .tabEdition")).to_have_text("1.0")
        page.keyboard.press("Control+k")
        field("搜索命令或草稿").fill("1.1 雾港 风暴季 普通扩展")
        match=page.locator(".manager .cmd.familyResult")
        expect(match).to_have_count(1)
        expect(match).to_contain_text("1.1 · 雾港集市 · 普通扩展")
        page.set_viewport_size(dict(width=320,height=812))
        expect(match.locator("small")).to_be_visible()
        shot("command-320")
        match.tap()
        expect(page.locator(".tabStrip .selected .tabEdition")).to_have_text("1.1")
        button("更多").tap()
        chooser=field("切换文档")
        expect(chooser.locator("option")).to_have_count(2)
        shot("switch-320")
        chooser.select_option(index=0)
        page.set_viewport_size(dict(width=1366,height=812))
        expect(page.locator(".tabStrip .selected .tabEdition")).to_have_text("1.0")
        shot("tabs")
        assert not errors,errors
        print(tag,"16 drafts, title + family + edition + role, command, tabs and touch switch OK",flush=True)
    except Exception:
        print(errors,flush=True)
        shot("switch-failure")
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
