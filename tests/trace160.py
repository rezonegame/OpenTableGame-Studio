"""Save and reopen a public replay step as evidence for a design goal offline in both prebuilt Studio variants."""
import json
from urllib.parse import urlsplit
from playwright.sync_api import sync_playwright, expect
from audit115 import MEASURE, ROOT, TOOLS

OUT = ROOT / "output" / "trace160"
OUT.mkdir(exist_ok=True, parents=True)


def exercise(browser, portable):
    tag = "portable" if portable else "desktop"
    page = browser.new_page(viewport={"width": 1366, "height": 812}, has_touch=True)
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
        return page.get_by_label(name, exact=True)

    def shot(name):
        page.screenshot(path=OUT / (tag + "-" + name + ".png"))

    def tool(name):
        button("切换组件").click()
        page.locator("dialog[open] .directory").get_by_text(name, exact=True).first.click()
        page.locator(dict(TOOLS)[name]).first.wait_for()

    def export():
        with page.expect_download() as job:
            button("导出 JSON").click()
        return json.loads(job.value.path().read_bytes())

    def check(name):
        query = MEASURE.replace("querySelectorAll(q)", "querySelectorAll('.traceRead[open] :is('+q+')')").replace(
            "'html','.docTabs','.workspace','main'", "'.traceRead','.traceBody'")
        for width in (320, 360, 480, 481, 1366):
            page.set_viewport_size({"width": width, "height": 812})
            result = page.evaluate(query, 44 if width <= 900 else 24)
            if width in (320, 481, 1366):
                shot(name + "-" + str(width))
            for k in ("clipped", "blocked", "overflow", "small"):
                assert not result[k], (name, width, k, result[k][:6])

    try:
        page.route("**/*", serve)
        page.context.set_offline(portable)
        page.goto((ROOT / "portable/index.html").as_uri() if portable else "http://localhost/index.html")
        page.locator(".intro input[type=file]").set_input_files(ROOT / "docs/examples/lightkeeper.json")
        page.locator(".seq").wait_for()
        original = export()
        tool("试玩记录")
        button("设定目标").click()
        title="最后一轮灯油不足时，玩家能否独立发现留守灯塔的价值"
        field("目标名称").fill(title)
        field("观察标准").fill("两位守灯人各自提出一次补给决策")
        button("保存目标").click()
        tool("机制编排")
        button("回合推演").click()
        button("局内回放").click()
        button("上一步").click()
        button("验证下一步").click()
        button("存为模拟证据").click()
        panel=page.locator(".traceRead[open]")
        expect(panel).to_contain_text("全员失败")
        expect(panel).to_contain_text("1 → 0")
        expect(panel).to_contain_text("试算 · 未执行")
        check("save")
        page.set_viewport_size({"width":320,"height":812})
        button("取消").tap()
        expect(panel).to_have_count(0)
        button("存为模拟证据").tap()
        field("推演对应的设计目标").select_option(label=title)
        expect(button("存入试玩记录")).to_be_in_viewport(ratio=1)
        button("存入试玩记录").tap()
        expect(button("已存入试玩记录")).to_be_disabled()
        button("关闭推演检查").tap()
        page.set_viewport_size({"width":1366,"height":812})
        saved=export()
        assert saved["sequence"]==original["sequence"]
        assert len(saved["plays"])==len(original["plays"])+1
        play=saved["plays"][0]
        assert play["source"]=="simulation" and play["goalTitle"]==title
        assert play["trace"]["mode"]=="preview" and play["trace"]["step"]==8
        button("撤销").click()
        assert export()["plays"]==original["plays"]
        button("重做").click()
        assert export()["plays"][0]==play
        field("交易价格 · 金币").fill("7")
        field("交易价格 · 金币").blur()
        tool("试玩记录")
        button("复看推演").first.click()
        expect(panel).to_contain_text("送入内港")
        expect(panel).to_contain_text("试算 · 未执行")
        expect(panel).to_contain_text("1 → 0")
        expect(button("存入试玩记录")).to_have_count(0)
        check("read")
        button("关闭推演证据").click()
        assert not errors,errors
        print(tag,"goal-linked historical step, loss preview, undo/redo, read-only evidence and touch OK",flush=True)
    except Exception:
        shot("failure")
        print(tag, errors, flush=True)
        raise
    finally:
        page.close()


if __name__ == "__main__":
    with sync_playwright() as pw:
        browser = pw.chromium.launch(channel="msedge", headless=True)
        for portable in (False, True):
            exercise(browser, portable)
        browser.close()
