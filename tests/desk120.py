"""Offline interaction checks for both Studio builds. Build both variants first."""
from playwright.sync_api import sync_playwright, expect
from urllib.parse import urlsplit
from audit115 import MEASURE, ROOT, TOOLS

OUT = ROOT / "output" / "release121"
OUT.mkdir(exist_ok=True, parents=True)

def exercise(browser, portable):
    tag = "portable" if portable else "desktop"
    page = browser.new_page(viewport={"width":1366, "height":812}, has_touch=True)
    page.set_default_timeout(11000)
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

    def tool(name):
        button("切换组件").click()
        page.locator("dialog[open] .directory").get_by_text(name,exact=True).first.click()
        page.locator(dict(TOOLS)[name]).first.wait_for()

    def check(width):
        result = page.evaluate(MEASURE,44 if width<=900 else 24)
        for k in ("clipped","blocked","overflow","small"):
            assert not result[k], (width,k,result[k][:6])

    try:
        page.route("**/*",serve)
        page.context.set_offline(portable)
        page.goto((ROOT / "portable/index.html").as_uri() if portable else "http://localhost/index.html")
        button("示例 · 雪线远征").click()
        page.locator(".seq").wait_for()
        field("文档名").fill("雪线远征 · 协作")
        tool("批量设计")
        page.locator('.status[data-state="已自动保存"]').wait_for()
        before = page.evaluate("Object.fromEntries(Object.entries(localStorage).filter(([k])=>k.startsWith('otgs.v1:')))")
        button("专业分屏").click()
        side = field("副视图")
        expect(side).to_have_value("card")
        inputs = field("配件名称")
        face = field("副视图卡名")
        old = inputs.nth(1).input_value()
        inputs.nth(1).click()
        expect(face).to_have_value(old)
        check(1366)
        shot("batch")
        assert before and before == page.evaluate("Object.fromEntries(Object.entries(localStorage).filter(([k])=>k.startsWith('otgs.v1:')))")
        page.keyboard.press("F6")
        expect(face).to_be_focused()
        page.keyboard.press("F6")
        expect(inputs.nth(1)).to_be_focused()
        inputs.nth(1).fill("极夜风暴")
        expect(face).to_have_value("极夜风暴")
        button("撤销").click()
        expect(face).to_have_value(old)
        expect(inputs.nth(1)).to_have_value(old)
        button("重做").click()
        expect(face).to_have_value("极夜风暴")
        button("固定卡牌").click()
        inputs.first.click()
        expect(face).to_have_value("极夜风暴")
        face.fill("骤雪")
        expect(inputs.nth(1)).to_have_value("骤雪")
        button("固定卡牌").click()
        expect(face).to_have_value(inputs.first.input_value())
        page.keyboard.press("F4")
        expect(page.locator("#studio-inspector")).to_be_visible()
        page.keyboard.press("F4")
        expect(face).to_be_visible()
        page.keyboard.press("F8")
        expect(page.locator(".deskPane")).to_have_count(0)
        page.keyboard.press("F8")
        expect(face).to_be_visible()
        grip = field("调整副视图大小")
        grip.press("ArrowLeft")
        expect(grip).to_have_attribute("aria-valuenow","364")
        button("分屏布局").click()
        button("靠左").click()
        shot("layout")
        with page.expect_download() as rec:
            button("导出布局").click()
        data = rec.value.path().read_bytes()
        assert b"otgs.layout" in data and "雪线".encode() not in data
        button("底部").click()
        button("完成").click()
        expect(grip).to_have_attribute("aria-orientation","horizontal")
        shot("bottom")
        button("分屏布局").click()
        file = page.locator(".deskSettings input[type=file]")
        file.set_input_files({"name":"bad.json","mimeType":"application/json","buffer":b'{}'})
        expect(page.locator(".deskSettings [role=status]")).to_contain_text("无法识别")
        file.set_input_files({"name":"test.json","mimeType":"application/json","buffer":data})
        expect(page.locator(".workspace")).to_have_attribute("data-dock","left")
        button("靠右").click()
        button("完成").click()
        side.select_option("rules")
        field("副视图规则正文").fill("首位登顶的玩家获得 {价格} 枚金币。")
        expect(page.locator(".companionResolved")).to_contain_text("首位登顶")
        tool("规则书")
        rule = page.locator("textarea.rules").first
        expect(rule).to_have_value("首位登顶的玩家获得 {价格} 枚金币。")
        side.select_option("setup")
        field("副视图开局方案").wait_for()
        shot("rules")
        rule.focus()
        rule.evaluate("e=>e.setSelectionRange(2,5)")
        button("新建或打开文档").click()
        page.locator(".tasks button").first.click()
        field("文档名").fill("风暴扩展")
        page.locator(".tabStrip button").filter(has_text="雪线远征").first.click()
        expect(side).to_have_value("setup")
        assert rule.evaluate("e=>[e.selectionStart,e.selectionEnd]")==[2,5]
        button("撤销").click()
        assert "首位登顶" not in rule.input_value()
        button("重做").click()
        expect(rule).to_have_value("首位登顶的玩家获得 {价格} 枚金币。")
        page.locator('.status[data-state="已自动保存"]').wait_for()
        page.reload()
        button("恢复上次会话 · 2 份").wait_for()
        shot("resume")
        button("恢复上次会话 · 2 份").click()
        expect(side).to_have_value("setup")
        expect(rule).to_have_value("首位登顶的玩家获得 {价格} 枚金币。")
        expect(page.locator(".tabStrip > div")).to_have_count(2)
        expect(button("撤销")).to_be_disabled()
        side.select_option("kit")
        page.locator(".companionTotals").wait_for()
        side.select_option("play")
        field("副视图试玩笔记").wait_for()
        side.select_option("card")
        for name,selector in TOOLS:
            tool(name)
            expect(face).to_be_visible()
            assert page.locator(".workspace").evaluate("el=>el.scrollWidth<=el.clientWidth+1"),name
        tool("批量设计")
        for w in (1024,768,390,360,320):
            page.set_viewport_size({"width":w,"height":812})
            page.evaluate("new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(()=>r())))")
            shot(str(w)+"-main")
            check(w)
            if w<=900:
                button("查看副视图").tap()
                expect(face).to_be_visible()
                shot(str(w)+"-side")
                check(w)
                button("返回主视图").tap()
                expect(inputs.first).to_be_visible()
        button("查看副视图").tap()
        button("关闭分屏").tap()
        expect(inputs.first).to_be_visible()
        assert not errors, errors
        print(tag, "12 primary tools, 5 side views, tab restore, single undo, layout transfer and 5 widths passed",flush=True)
    except Exception:
        shot("failure")
        print(tag,errors,flush=True)
        raise
    finally:
        page.close()

if __name__ == "__main__":
    with sync_playwright() as pw:
        browser = pw.chromium.launch(channel="msedge", headless=True)
        for portable in (False,True):
            exercise(browser,portable)
        browser.close()
