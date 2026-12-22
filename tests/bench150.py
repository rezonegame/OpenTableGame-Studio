"""Offline interaction checks for both Studio builds. Build both variants first."""
from playwright.sync_api import sync_playwright, expect
from urllib.parse import urlsplit
from audit115 import MEASURE, ROOT, TOOLS

OUT = ROOT / "output" / "release150"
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

    def tool(name):
        button("切换组件").click()
        page.locator("dialog[open] .directory").get_by_text(name,exact=True).first.click()
        page.locator(dict(TOOLS)[name]).first.wait_for()

    def check(width):
        q = MEASURE.replace("querySelectorAll(q)","querySelectorAll('.bench :is('+q+')')").replace("'html','.docTabs','.workspace','main'","'.bench','.benchScroll'")
        result = page.evaluate(q,44 if width<=900 else 24)
        for k in ("clipped","blocked","overflow","small"):
            assert not result[k], (width,k,result[k][:6])

    try:
        page.route("**/*",serve)
        page.context.set_offline(portable)
        page.goto((ROOT / "portable/index.html").as_uri() if portable else "http://localhost/index.html")

        import json
        def export():
            with page.expect_download() as job: button("导出 JSON").click()
            return json.loads(job.value.path().read_bytes())
        def look(name):
            for w in (661,660,360,320,1366):
                page.set_viewport_size(dict(width=w,height=812))
                page.evaluate("new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)))")
                shot(f"{name}-{w}")
                check(w)
        button("创意原型").click()
        button("设计牌组").click()
        button("试发手牌").click()
        button("创建独立原型").click()
        expect(page.locator(".felt button.piece img")).to_have_count(18)
        original=export()
        tool("设计实验室")
        page.locator(".actionTest").click()
        field("验证行动").select_option("0:2")
        result=page.locator(".bench .proof")
        expect(result).to_contain_text("6 → 3")
        expect(result).to_contain_text("0 → 4")
        field("验证发牌编号").fill("0")
        expect(result).to_contain_text("发牌编号")
        field("验证发牌编号").fill("95")
        button("自定起点").click()
        field("试验资源").select_option(index=0)
        field("试验起始值").fill("3")
        expect(result).to_contain_text("全员失败")
        button("连续试发 100 次").click()
        expect(page.locator(".sampling")).to_contain_text("试发 100 次",timeout=15000)
        sample=page.locator(".sampling [role=status]").inner_text()
        print(tag, sample,flush=True)
        look("probe")
        page.locator(".examples button").filter(has_text="试受阻编号").click()
        expect(result).to_contain_text("手中没有这张牌")
        field("验证发牌编号").fill("95")
        field("试验起始值").fill("2")
        expect(result).to_contain_text("还差 1")
        button("关闭行动试验台").click()
        assert export()["sequence"]==original["sequence"]
        page.locator(".actionTest").click()
        field("验证行动").select_option("0:2")
        button("编辑这条行动").click()
        expect(page.locator(".seq .seg button").first).to_be_visible()
        page.locator(".actionEdit").nth(2).get_by_text("单独验证",exact=True).click()
        expect(field("验证行动")).to_have_value("0:2")
        button("存为行为资产").click()
        expect(field("选取行动 飞跃")).to_be_checked()
        expect(field("选取行动 加固")).not_to_be_checked()
        button("关闭个人资料库").click()
        page.locator(".actionEdit").nth(2).get_by_text("单独验证",exact=True).click()
        button("记为待验证问题").click()
        expect(page.locator("dialog[open] textarea").first).to_have_value(__import__("re").compile("单步验证"))
        button("确认写入").click()
        page.locator(".plane .memo").first.wait_for()
        data=export()
        assert data["sequence"]==original["sequence"]
        assert any("单步验证" in p["text"] and p.get("issue") for p in data["items"])
        assert not errors,errors
        print(tag, "action isolation, hand availability, immediate loss, boundary, asset selection and evidence handoff OK",flush=True)
    except Exception:
        shot("bench-failure")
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
