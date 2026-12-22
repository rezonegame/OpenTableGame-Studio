"""Offline interaction checks for both Studio builds. Build both variants first."""
from playwright.sync_api import sync_playwright, expect
from urllib.parse import urlsplit
from audit115 import MEASURE, ROOT, TOOLS

OUT = ROOT / "output" / "release140"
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
        def groups():
            card_tool()
            button("整组资产").click()
            page.locator(".groups140").wait_for()
        def publish(label):
            button("核对整组").click()
            button(label).click()
            expect(page.locator(".gInfo")).to_contain_text("已存入")
        def edit_count(qty, text=None):
            button("快速编辑").click()
            if text: page.locator(".cardFields textarea").fill(text)
            page.locator('.cardFields input[type=number]').fill(str(qty))
            button("完成编辑").click()
        def sizes(label):
            for w in (721,720,360,320,1366):
                resize(w)
                shot(f"{label}-{w}")
                check(w)
        button("示例 · 雪线远征").click()
        page.locator(".seq").wait_for()
        tool("卡牌设计")
        page.locator(".playing").filter(has_text="风雪").first.click()
        groups()
        button("存为整组").click()
        field("整组名称").fill("北境天气")
        publish("确认存入整组")
        data=json.loads(download("导出整组"))
        assert data["format"]=="otgs.card-set/1" and len(data["entry"]["set"]["cards"])==2, data
        button("套到已有牌").click()
        expect(field("复用版式")).to_be_checked()
        for layer in ("内容","公式","制作"): expect(field("复用"+layer)).not_to_be_checked()
        field("预览来源卡牌").select_option(index=1)
        expect(page.locator(".gFace")).to_contain_text("风雪")
        shot("apply")
        button("预览更改").click()
        button("返回调整").click()
        close()
        button("新建或打开文档").click()
        page.locator(".tasks .parts button").first.click()
        field("文档名").fill("风暴扩展")
        groups()
        button("引用整组").click()
        field("整组目标牌堆").fill("极夜")
        resize(320)
        button("预览来源牌面").click()
        field("预览来源卡牌").select_option(index=1)
        expect(page.locator(".gFace")).to_contain_text("风雪")
        check(320)
        button("收起来源牌面").click()
        sizes("sets")
        button("预览更改").click()
        button("清空勾选").click()
        expect(button("确认写入整组")).to_be_disabled()
        button("全选可用行").click()
        button("确认写入整组").click()
        expect(page.locator(".playing")).to_have_count(3)
        page.locator(".playing").filter(has_text="风雪").first.click()
        edit_count(6)
        saved()
        switch("雪线远征")
        edit_count(4,"失去 1 份补给。若有营地，免除此效果。")
        groups()
        button("发布整组新版").click()
        publish("确认发布整组 v2")
        v2=download("导出整组")
        assert "previousSet" not in json.loads(v2)["entry"]
        close()
        switch("风暴扩展")
        button("核对整组 · v1").click()
        button("预览更改").click()
        expect(page.locator(".gReview")).to_contain_text("本稿已改")
        sizes("review-set")
        if portable: resize(360)
        button("确认写入整组").click()
        expect(page.locator(".playing").filter(has_text="风雪")).to_contain_text("免除此效果")
        resize(1366)
        button("撤销").click()
        expect(page.locator(".playing").filter(has_text="风雪")).not_to_contain_text("免除此效果")
        button("重做").click()
        expect(page.locator(".playing").filter(has_text="风雪")).to_contain_text("免除此效果")
        saved()
        page.reload()
        button("恢复上次会话 · 2 份").click()
        page.locator(".playing").first.wait_for()
        doc=json.loads(download("导出 JSON"))
        linked=[p for p in doc["items"] if p.get("setLink")]
        assert len(linked)==2 and all(p["pile"]=="极夜" and p["setLink"]["version"]==2 for p in linked),linked
        assert next(p["n"] for p in linked if p["title"]=="风雪")==6
        groups()
        page.locator(".groups140 summary").filter(has_text="版本与移除").click()
        button("将 v1 恢复为新版").click()
        button("确认发布整组 v3").click()
        expect(page.locator(".gInfo")).to_contain_text("v3")
        button("解除整组引用").click()
        button("确认解除整组").click()
        expect(page.locator(".playing")).to_have_count(3)
        saved()
        assert not any(p.get("setLink") for p in json.loads(download("导出 JSON"))["items"])
        page.reload()
        page.locator(".splash:not(.loading)").wait_for()
        page.locator(".intro input[type=file]").set_input_files(dict(name="snow.card-set.json",mimeType="application/json",buffer=v2))
        expect(page.locator(".gInfo")).to_contain_text("独立副本")
        button("确认存入整组").click()
        button("预览更改").click()
        button("确认并新建").click()
        expect(page.locator(".playing")).to_have_count(2)
        expect(page.locator(".playing").filter(has_text="风雪")).to_contain_text("免除此效果")
        saved()
        tool("批量设计")
        field("选择第 1 行").check()
        field("选择第 2 行").check()
        button("整组复用").click()
        button("存为整组").click()
        expect(field("保存范围")).to_have_value("picked")
        expect(page.locator(".gNames")).to_contain_text("2 款")
        close()
        assert not errors,errors
        print(tag,"set publish, reference, preserve overrides, undo/redo, reload, restore, detach, fork and create OK",flush=True)
    except Exception:
        shot("set-failure")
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
