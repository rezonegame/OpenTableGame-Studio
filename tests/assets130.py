"""Offline interaction checks for both Studio builds. Build both variants first."""
from playwright.sync_api import sync_playwright, expect
from urllib.parse import urlsplit
from audit115 import MEASURE, ROOT, TOOLS

OUT = ROOT / "output" / "release130"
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
        q = MEASURE.replace("querySelectorAll(q)","querySelectorAll('.assetDesk :is('+q+')')").replace("'html','.docTabs','.workspace','main'","'.assetDesk','.assetBody'")
        result = page.evaluate(q,44 if width<=900 else 24)
        for k in ("clipped","blocked","overflow","small"):
            assert not result[k], (width,k,result[k][:6])

    try:
        page.route("**/*",serve)
        page.context.set_offline(portable)
        page.goto((ROOT / "portable/index.html").as_uri() if portable else "http://localhost/index.html")
        import json
        def card_tool():
            button("卡牌资产").click()
            page.locator("dialog.assetDesk[open] .assetBody > div").first.wait_for()
        def saved():
            page.locator('.status[data-state="已自动保存"]').wait_for()
        def close():
            button("关闭个人资料库").click()
            page.locator("dialog.assetDesk").wait_for(state="detached")
        def switch(title):
            page.locator(".tabStrip button").filter(has_text=title).first.click()
        def resize(width):
            page.set_viewport_size(dict(width=width,height=812))
            page.evaluate("new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)))")
        def download(name):
            with page.expect_download() as job: button(name).click()
            return job.value.path().read_bytes()
        button("示例 · 雪线远征").click()
        page.locator(".seq").wait_for()
        tool("卡牌设计")
        page.locator(".playing").filter(has_text="风雪").first.click()
        card_tool()
        shot("empty")
        button("存入个人库").click()
        button("确认存入").click()
        expect(page.locator(".assetReport")).to_contain_text("已存入")
        shot("asset")
        check(1366)
        assert json.loads(download("导出资产"))["format"]=="otgs.card/1"
        close()
        button("新建或打开文档").click()
        page.locator(".tasks .parts button").first.click()
        field("文档名").fill("风暴扩展")
        card_tool()
        field("插入张数").fill("6")
        field("放入牌堆").fill("极夜")
        for w in (721,720,360,320,1366):
            resize(w)
            shot(f"copy-{w}")
            check(w)
        button("引用到本稿").click()
        expect(page.locator(".playing.active")).to_contain_text("风雪")
        saved()
        switch("雪线远征")
        button("快速编辑").click()
        page.locator(".cardFields textarea").fill("失去 1 份补给。若有营地，免除此效果。")
        page.locator('.cardFields input[type=number]').fill("4")
        button("完成编辑").click()
        card_tool()
        button("发布新版").click()
        shot("publish")
        button("确认发布 v2").click()
        expect(page.locator(".assetReport")).to_contain_text("v2")
        close()
        switch("风暴扩展")
        card_tool()
        expect(field("接收效果")).to_be_checked()
        expect(field("接收基础张数")).not_to_be_checked()
        expect(field("接收牌堆")).not_to_be_checked()
        for w in (1366,360,320,1366):
            resize(w)
            shot(f"review-{w}")
            check(w)
        if portable: resize(360)
        button("接收 1 项").click()
        expect(page.locator(".playing.active")).to_contain_text("失去 1 份补给")
        resize(1366)
        button("撤销").click()
        expect(page.locator(".playing.active")).not_to_contain_text("免除此效果")
        button("重做").click()
        expect(page.locator(".playing.active")).to_contain_text("免除此效果")
        saved()
        page.reload()
        button("恢复上次会话 · 2 份").click()
        expect(page.locator(".playing.active")).to_contain_text("免除此效果")
        data=json.loads(download("导出 JSON"))
        p=next(i for i in data["items"] if i.get("assetLink"))
        assert p["n"]==6 and p["pile"]=="极夜" and p["assetLink"]["version"]==2
        card_tool()
        page.locator(".assetTabs button").first.click()
        v2=download("导出资产")
        button("移除").click()
        button("确认移除").click()
        expect(page.locator(".assetReport")).to_contain_text("移除")
        button("本稿引用 1").click()
        expect(page.locator(".assetDetail")).to_contain_text("仍可编辑")
        button("去导入资产").click()
        field("选择卡牌资产文件").set_input_files(dict(name="snow.card.json",mimeType="application/json",buffer=v2))
        button("确认导入").click()
        expect(page.locator(".assetReport")).to_contain_text("v2")
        button("本稿引用 1").click()
        button("解除引用").click()
        button("确认解除").click()
        expect(page.locator(".playing.active")).to_contain_text("免除此效果")
        card_tool()
        button("复制到本稿").click()
        expect(page.locator(".playing")).to_have_count(3)
        saved()
        page.reload()
        page.locator(".splash:not(.loading)").wait_for()
        def import_pack():
            page.locator(".intro input[type=file]").set_input_files(dict(name="snow.card.json",mimeType="application/json",buffer=v2))
        import_pack()
        button("引用并新建").wait_for()
        close()
        expect(button("恢复上次会话 · 2 份")).to_be_visible()
        import_pack()
        button("引用并新建").click()
        expect(page.locator(".playing")).to_have_count(1)
        expect(page.locator(".playing.active")).to_contain_text("免除此效果")
        saved()
        assert not errors,errors
        print(tag, "v1 to v2, protected local pile and quantity, undo/redo, reload, JSON, remove, relink, detach, independent copy OK",flush=True)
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
