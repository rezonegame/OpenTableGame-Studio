"""Check the idea-to-play workflow offline in both prebuilt Studio variants."""
import json
import fitz
from urllib.parse import urlsplit
from playwright.sync_api import sync_playwright, expect
from audit115 import MEASURE, ROOT, TOOLS

OUT = ROOT / "output" / "idea140"
OUT.mkdir(exist_ok=True, parents=True)


def exercise(browser, portable):
    tag = "portable" if portable else "desktop"
    page = browser.new_page(viewport={"width": 1366, "height": 812}, has_touch=True)
    page.set_default_timeout(15000)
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
        query = MEASURE.replace("querySelectorAll(q)", "querySelectorAll('.ideas140 :is('+q+')')").replace(
            "'html','.docTabs','.workspace','main'", "'.ideas140','.ideaContent'")
        for width in (320, 390, 768, 1366):
            page.set_viewport_size({"width": width, "height": 812})
            result = page.evaluate(query, 44 if width <= 900 else 24)
            if width in (320, 1366):
                shot(name + "-" + str(width))
            for k in ("clipped", "blocked", "overflow", "small"):
                assert not result[k], (name, width, k, result[k][:6])

    try:
        page.route("**/*", serve)
        page.context.set_offline(portable)
        page.goto((ROOT / "portable/index.html").as_uri() if portable else "http://localhost/index.html")
        button("创意原型").tap()
        expect(field("原型名称")).to_have_value("无声之桥")
        check("idea")
        button("设计牌组").tap()
        field("玩家人数").fill("8")
        expect(page.locator("dialog.ideas140 .issue")).to_contain_text("起手还差 6 张")
        expect(button("试发手牌")).to_be_disabled()
        field("玩家人数").fill("2")
        check("deck")
        button("试发手牌").tap()
        page.set_viewport_size({"width": 320, "height": 812})
        button("试打 飞跃").tap()
        expect(page.locator(".ideas140 .tip")).to_be_in_viewport(ratio=0.95)
        expect(page.locator(".ideas140 .tip")).to_contain_text("玩家 1 得分 4")
        expect(page.locator(".ideas140 .tip")).to_contain_text("6 → 3")
        check("hands")
        button("创建独立原型").tap()
        pieces = page.locator(".felt button.piece")
        expect(pieces).to_have_count(18)
        expect(page.locator(".felt button.piece img")).to_have_count(18)
        expect(page.locator(".felt button.slot")).to_have_count(4)
        shot("table")
        pieces.first.scroll_into_view_if_needed()
        rect = pieces.first.bounding_box()
        x, y = rect["x"] + rect["width"]/2, rect["y"] + rect["height"]/2
        page.mouse.move(x, y)
        page.mouse.down()
        page.mouse.move(x + 26, y + 40, steps=5)
        page.mouse.up()
        assert pieces.first.bounding_box()["x"] > rect["x"] + 15
        page.locator('.status[data-state="已自动保存"]').wait_for()
        tool("机制编排")
        button("玩家 1 查看手牌").click()
        expect(page.locator(".seq .hand article")).to_have_count(3)
        page.locator('.seq [data-guide="move"]').filter(has_text="飞跃").click()
        button("玩家 2 查看手牌").wait_for()
        tool("规则书")
        assert "[[流程]]" in page.locator("textarea.rules").input_value()
        tool("制作清单")
        pdf = OUT / (tag + "-bridge.pdf")
        with page.expect_download(timeout=30000) as job:
            button("全部 PDF · 仅卡牌").click()
        job.value.save_as(pdf)
        page.locator(".notice button").first.click()
        with fitz.open(pdf) as cards:
            assert sum(len(p.get_image_info()) for p in cards) == 18
        orig = export()
        assert sum(c["n"] for c in orig["items"] if c["kind"] == "card") == 18
        assert orig["sequence"]["run"]["choices"] == [2]
        tool("设计方法")
        button("带问题做原型").click()
        question = "希望玩家在哪个瞬间感到紧张？"
        expect(field("原型灵感")).to_have_value(question)
        button("换个组合").click()
        expect(field("原型灵感")).to_have_value(question)
        button("关闭创意原型").click()
        button("放弃修改").click()
        button("用此方法练习").click()
        field("练习回答").fill("最后一桶燃油留给谁？")
        button("用回答做原型").click()
        expect(field("原型灵感")).to_have_value("最后一桶燃油留给谁？")
        field("原型名称").fill("夜渡")
        button("设计牌组").click()
        field("卡名 1").fill("领航")
        button("试发手牌").click()
        button("创建独立原型").click()
        expect(pieces).to_have_count(18)
        new = export()
        assert new["id"] != orig["id"] and new["title"] == "夜渡"
        assert new["items"][0]["title"] == "领航"
        assert any(c["text"] == "最后一桶燃油留给谁？" for c in new["items"])
        page.locator(".docTabs").get_by_text("无声之桥", exact=True).first.click()
        expect(field("练习回答")).to_have_value("最后一桶燃油留给谁？")
        assert not errors, errors
        print(tag, "idea, deck, deal, play, 18 printed cards, JSON, method and separate draft OK", flush=True)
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
