"""Offline interaction checks for both Studio builds. Build both variants first."""
from playwright.sync_api import sync_playwright, expect
from urllib.parse import urlsplit
from audit115 import MEASURE, ROOT

OUT = ROOT / "output" / "knowledge140"
OUT.mkdir(exist_ok=True, parents=True)

def exercise(browser, portable):
    tag = "portable" if portable else "desktop"
    page = browser.new_page(viewport={"width":1366, "height":812}, has_touch=True)
    page.set_default_timeout(26000)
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

    def check(width):
        q = MEASURE.replace("querySelectorAll(q)","querySelectorAll('.resources :is('+q+')')").replace("'html','.docTabs','.workspace','main'","'.resources','.browser'")
        result = page.evaluate(q,44 if width<=900 else 24)
        for k in ("clipped","blocked","overflow","small"):
            assert not result[k], (width,k,result[k][:6])

    try:
        page.route("**/*",serve)
        page.context.set_offline(portable)
        page.goto((ROOT / "portable/index.html").as_uri() if portable else "http://localhost/index.html")
        def resize(width):
            page.set_viewport_size(dict(width=width,height=812))
            page.evaluate("new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)))")
        button("设计资源库").click()
        lib=page.locator("dialog.resources")
        expect(lib).to_contain_text("找到 50 条")
        button("管理资料包").click()
        file=lib.locator("input[type=file]")
        file.set_input_files(str(ROOT/"examples/table-check.resources.json"))
        expect(lib).to_contain_text("新增 4 条")
        shot("pack")
        button("确认安装").click()
        expect(lib).to_contain_text("已安装")
        button("浏览资料").click()
        field("搜索设计资料").fill("节奏 等待")
        expect(lib.locator(".detail h2")).to_have_text("回合空档观察")
        button("☆ 收藏").click()
        expect(button("取消收藏")).to_be_visible()
        button("全部资料").click()
        field("搜索设计资料").fill("人数缩放")
        expect(lib.locator(".detail h2")).to_have_text("人数缩放")
        field("牌堆张数").fill("5")
        expect(lib.locator(".experiment strong")).to_contain_text("还差 1 张")
        shot("check")
        check(1366)
        lib.locator(".related button").first.click()
        expect(lib.locator(".detail h2")).to_have_text("轮抽")
        button("← 返回上条").click()
        expect(field("搜索设计资料")).to_have_value("人数缩放")
        expect(field("牌堆张数")).to_have_value("5")
        button("加入本次清单").click()
        lib.locator(".bundle summary").click()
        with page.expect_download() as got:button("导出清单 Markdown").click()
        assert "还差 1 张" in got.value.path().read_text(encoding="utf8")
        button("关闭资料库").click()
        page.reload()
        button("设计资源库").click()
        button("只看收藏").click()
        expect(lib.locator(".detail h2")).to_have_text("回合空档观察")
        button("全部资料").click()
        field("搜索设计资料").fill("合作 信息")
        expect(lib.locator(".detail h2")).to_have_text("合作与信息限制")
        for w in (681,680,360,320,1366):
            resize(w)
            shot(f"entry-{w}")
            check(w)
        if portable:resize(360)
        first=lib.locator(".step p").first.inner_text()
        last=lib.locator(".step p").last.inner_text()
        button("带入快速原型").click()
        idea=page.locator("dialog.ideas140")
        expect(idea).to_contain_text("设计资源库 · 合作与信息限制")
        expect(field("原型名称")).to_have_value("合作与信息限制")
        assert first in field("原型灵感").input_value()
        expect(field("首局观察")).to_have_value(last)
        shot("idea")
        button("关闭创意原型").click()
        resize(1366)
        button("示例 · 雪线远征").click()
        page.locator(".seq").wait_for()
        button("切换组件").click()
        page.locator("dialog[open] .directory").get_by_text("开局配置",exact=True).first.click()
        page.locator(".opening").first.wait_for()
        button("相关知识 · 人数缩放").click()
        expect(lib.locator(".detail h2")).to_have_text("人数缩放")
        expect(lib.locator(".experiment")).to_contain_text("本稿 · 天气")
        expect(lib.get_by_label("牌堆张数",exact=True)).to_have_value("5")
        shot("context")
        field("搜索设计资料").fill("合作 信息")
        button("去规则书 ↗").click()
        expect(page.locator("textarea.rules").first).to_be_visible()
        assert not errors,errors
        print(tag,"pack, favorites, local trial, linked entries, worksheet, reload, responsive widths, prototype and editor context OK",flush=True)
    except Exception:
        shot("failure")
        print(tag,errors,flush=True)
        raise
    finally:
        page.close()

if __name__=="__main__":
    with sync_playwright() as pw:
        browser=pw.chromium.launch(channel="msedge",headless=True)
        for portable in (False,True):
            exercise(browser,portable)
        browser.close()
