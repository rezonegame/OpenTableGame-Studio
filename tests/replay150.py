"""Validate action previews, the replay timeline and protected forks offline in both prebuilt Studio variants."""
import json
from urllib.parse import urlsplit
from playwright.sync_api import sync_playwright, expect
from audit115 import MEASURE, ROOT, TOOLS

OUT = ROOT / "output" / "replay150"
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
        query = MEASURE.replace("querySelectorAll(q)", "querySelectorAll('.replay :is('+q+')')").replace(
            "'html','.docTabs','.workspace','main'", "'.replay','.repBody'")
        for width in (320, 360, 680, 681, 1366):
            page.set_viewport_size({"width": width, "height": 812})
            result = page.evaluate(query, 44 if width <= 900 else 24)
            if width in (320, 681, 1366):
                shot(name + "-" + str(width))
            for k in ("clipped", "blocked", "overflow", "small"):
                assert not result[k], (name, width, k, result[k][:6])

    try:
        page.route("**/*", serve)
        page.context.set_offline(portable)
        page.goto((ROOT / "portable/index.html").as_uri() if portable else "http://localhost/index.html")
        button("示例 · 雪线远征").click()
        page.locator(".seq").wait_for()
        field("交易价格 · 金币").fill("9")
        field("交易价格 · 金币").blur()
        button("回合推演").click()
        button("开始推演").click()
        panel=page.locator("dialog.replay[open]")
        button("行动验证").click()
        expect(panel).to_contain_text("可以执行")
        expect(panel).to_contain_text("12 → 11")
        button("关闭推演检查").click()
        assert not export()["sequence"]["run"]["choices"]
        page.locator(".seq [data-guide=move]").filter(has_text="勘察天气").click()
        button("行动验证").click()
        expect(panel).to_contain_text("金币 还差 3")
        expect(button("执行此行动")).to_be_disabled()
        check("blocked")
        panel.get_by_role("button",name="运输补给",exact=True).click()
        expect(panel).to_contain_text("可以执行")
        check("valid")
        button("执行此行动").click()
        expect(panel).to_have_count(0)
        assert export()["sequence"]["run"]["choices"]==[0,1]
        button("局内回放").click()
        button("上一步").click()
        expect(panel).to_contain_text("勘察天气")
        expect(panel).to_contain_text("12 → 11")
        check("history")
        button("下一步").click()
        expect(panel).to_contain_text("运输补给")
        button("上一步").click()
        button("验证下一步").click()
        expect(panel).to_contain_text("金币 还差 3")
        button("回到当前").click()
        expect(panel).to_contain_text("运输补给")
        button("上一步").click()
        button("从此步继续").click()
        button("取消").click()
        button("从此步继续").click()
        check("fork")
        page.set_viewport_size({"width":320,"height":812})
        button("保留原局并继续").tap()
        expect(panel).to_have_count(0)
        page.set_viewport_size({"width":1366,"height":812})
        seq=export()["sequence"]
        assert seq["run"]["choices"]==[0] and seq["branches"][0]["choices"]==[0,1]
        button("撤销").click()
        seq=export()["sequence"]
        assert seq["run"]["choices"]==[0,1] and not seq.get("branches"),seq
        button("重做").click()
        button("局内回放").click()
        field("回放路线").select_option("0")
        expect(panel).to_contain_text("当前推演不变")
        expect(panel).to_contain_text("运输补给")
        button("上一步").click()
        expect(button("从此步继续")).to_have_count(0)
        button("关闭推演检查").click()
        field("交易价格 · 金币").fill("3")
        field("交易价格 · 金币").blur()
        expect(page.locator(".seq .warn").first).to_contain_text("旧推演已暂停")
        button("局内回放").click()
        expect(panel).to_contain_text("只读回放")
        button("验证下一步").click()
        expect(panel).to_contain_text("金币 还差 3")
        expect(button("执行此行动")).to_have_count(0)
        check("paused")
        button("关闭推演检查").click()
        page.locator('.status[data-state="已自动保存"]').wait_for()
        page.reload()
        button("创意原型").click()
        button("设计牌组").click()
        button("试发手牌").click()
        button("创建独立原型").click()
        page.locator(".felt button.piece").first.wait_for()
        tool("机制编排")
        button("行动验证").click()
        expect(field("验证行动")).to_have_count(0)
        button("查看出牌条件").click()
        field("验证行动").select_option("2")
        expect(panel).to_contain_text("6 → 3")
        button("执行此行动").click()
        button("行动验证").click()
        button("查看出牌条件").click()
        field("验证行动").select_option("2")
        expect(panel).to_contain_text("全员失败")
        check("loss")
        page.set_viewport_size({"width":320,"height":812})
        expect(panel.locator(".repConsequence")).to_be_in_viewport(ratio=1)
        button("仍要执行").tap()
        page.set_viewport_size({"width":1366,"height":812})
        expect(page.locator(".seq .round")).to_contain_text("全员失败")
        button("局内回放").click()
        button("上一步").click()
        expect(page.locator(".repNext")).to_contain_text("玩家 2")
        button("关闭推演检查").click()
        page.locator('.status[data-state="已自动保存"]').wait_for()
        assert export()["sequence"]["run"]["choices"]==[2,2]
        assert not errors, errors
        print(tag, "blocked and legal actions, step, fork, undo/redo, historical rules, hidden cards and shared loss OK",flush=True)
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
