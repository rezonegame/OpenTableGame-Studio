"""Two-build 2,005-card workflow on isolated profiles. Run after both builds."""
from playwright.sync_api import sync_playwright, expect
from urllib.parse import urlsplit
from audit115 import MEASURE, ROOT, TOOLS

OUT = ROOT / "output" / "release121"
OUT.mkdir(exist_ok=True, parents=True)

def exercise(browser, portable, measure=None):
    tag = "portable" if portable else "desktop"
    page = browser.new_page(viewport={"width":1366, "height":812}, has_touch=True)
    page.set_default_timeout(35000)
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
        from subprocess import check_output
        import json
        data=check_output(["node","--input-type=module","-e","import {create,piece} from './src/model.ts';const d=create(8);d.title='极区远征 · 两千款';d.items=Array.from({length:2005},(_,i)=>({...piece('地形-'+(i+1),'card',i%100*260,Math.floor(i/100)*180,'支付 {价格} 枚金币'),n:2}));console.log(JSON.stringify(d))"])
        page.locator('.splash').wait_for()
        page.locator('input[type=file]').first.set_input_files(dict(name="sample.json",mimeType="application/json",buffer=data))
        page.locator(".batchGrid").wait_for()
        if measure is not None:
            return measure(page, field, shot, tag, errors)
        page.keyboard.press("F9")
        pager = field("批量表页码")
        pager.fill("51")
        pager.press("Enter")
        first = field("配件名称").first
        expect(first).to_have_value("地形-1001")
        search = field("搜索批量配件")
        search.fill("地形-1001")
        check(1366)
        query = field("副视图搜索卡牌")
        query.fill("地形")
        field("副视图结果页").select_option("26")
        expect(field("副视图卡名")).to_have_value("地形-1")
        button("副视图下一张").click()
        expect(field("副视图卡名")).to_have_value("地形-2001")
        query.fill("#2005")
        query.press("Enter")
        expect(field("副视图卡名")).to_have_value("地形-2005")
        expect(first).to_have_value("地形-1001")
        button("定位到主表").click()
        expect(field("配件名称").last).to_have_value("地形-2005")
        expect(field("配件名称").last).to_be_focused()
        expect(pager).to_have_value("101")
        shot("locate")
        button("← 返回原筛选").click()
        expect(search).to_have_value("地形-1001")
        expect(first).to_have_value("地形-1001")
        search.fill("")
        first.click()
        query.fill("地形-2005")
        choice = field("副视图选择卡牌")
        choice.select_option(index=1)
        title = field("副视图卡名")
        expect(title).to_have_value("地形-2005")
        button("固定卡牌").click()
        field("副视图搜索卡牌").fill("")
        pager.fill("1")
        pager.press("Enter")
        assert choice.locator("option").count()<=81
        expect(field("配件名称")).to_have_count(20)
        title.fill("地形-2005-背风坡")
        field("配件名称").first.click()
        expect(title).to_have_value("地形-2005-背风坡")
        button("撤销").click()
        expect(title).to_have_value("地形-2005")
        button("重做").click()
        expect(title).to_have_value("地形-2005-背风坡")
        field("副视图").select_option("kit")
        expect(page.locator(".companionTotals")).to_contain_text("4010")
        field("副视图").select_option("card")
        page.locator('.status[data-state="已自动保存"]').wait_for()
        tool("卡牌设计")
        gallery=field("筛选卡牌")
        gallery.fill("地形-1001")
        button("列表").click()
        button("定位到卡牌").click()
        expect(page.locator(".cardRows button[aria-pressed=true]")).to_contain_text("背风坡")
        button("← 返回原筛选").click()
        expect(gallery).to_have_value("地形-1001")
        button("新建或打开文档").click()
        page.locator(".tasks button").first.click()
        page.locator(".tabStrip button").filter(has_text="极区远征").first.click()
        expect(gallery).to_have_value("地形-1001")
        expect(button("列表")).to_have_attribute("aria-pressed","true")
        expect(title).to_have_value("地形-2005-背风坡")
        page.locator('.status[data-state="已自动保存"]').wait_for()
        page.reload()
        page.locator(".resumeDraft").first.click()
        expect(title).to_have_value("地形-2005-背风坡",timeout=25000)
        with page.expect_download() as got:
            button("导出 JSON").click()
        d=json.loads(got.value.path().read_bytes())
        assert len(d["items"])==2005 and d["items"][-1]["title"]=="地形-2005-背风坡"
        assert d["items"][0]["title"]=="地形-1"
        assert not errors, errors
        shot("large")
        print(tag,"2005 cards, 4010 copies, filter/pin last, shared undo-redo, kit, reload + JSON passed",flush=True)
    except Exception:
        shot("large-error")
        print(tag,errors,flush=True)
        raise
    finally:
        page.close()

if __name__ == "__main__":
    with sync_playwright() as pw:
        browser = pw.chromium.launch(channel="msedge",headless=True)
        for portable in (False,True):
            exercise(browser,portable)
        browser.close()
