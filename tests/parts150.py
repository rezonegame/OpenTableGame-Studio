"""Offline interaction checks for both Studio builds. Build both variants first."""
from playwright.sync_api import sync_playwright, expect
from urllib.parse import urlsplit
from audit115 import MEASURE, ROOT, TOOLS

OUT = ROOT / "output" / "parts150"
OUT.mkdir(exist_ok=True, parents=True)

def exercise(browser, portable):
    tag = "portable" if portable else "desktop"
    page = browser.new_page(viewport={"width":1366, "height":812}, has_touch=True)
    page.set_default_timeout(16000)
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
        def atlas(title):
            page.locator(".tasks .parts button").last.click()
            field("文档名").fill(title)
            button("自由版图与配件").click()
        def library():
            page.locator('[data-studio="配件资产"]').click()
            page.locator(".parts150").wait_for()
        def edit(title,text):
            page.locator(".partStrip").get_by_text("快速编辑",exact=True).click()
            field("快速编辑配件名").fill(title)
            page.locator(".partStrip textarea").fill(text)
            page.locator(".partStrip").get_by_text("完成编辑",exact=True).click()
        def publish(label):
            button("核对配件").click()
            button(label).click()
            expect(page.locator(".parts150 .report")).to_contain_text("已存入")
        def sizes(stage):
            for width in (721,720,360,320,1366):
                resize(width)
                shot(f"{stage}-{width}")
                check(width)
        atlas("远征营地")
        button("＋ 异形配件").click()
        edit("营地","每轮补给")
        button("放到版图").click()
        button("放到版图").click()
        button("＋ 玩家面板").click()
        button("放到版图").click()
        library()
        button("存为配件资产").click()
        field("配件资产名称").fill("远征 · 营地与玩家面板")
        field("保存自由版图").check()
        expect(field("保存配件 营地")).to_be_disabled()
        check(1366)
        publish("确认存入配件")
        payload=download("导出配件")
        obj=json.loads(payload)
        assert obj["format"]=="otgs.part/1"
        assert len(obj["entry"]["part"]["tiles"])==2
        button("套到已有件").click()
        expect(field("复用配件版式")).to_be_checked()
        expect(field("复用配件内容")).not_to_be_checked()
        close()
        button("新建或打开文档").click()
        atlas("营地扩展")
        library()
        button("引用到本稿").click()
        expect(field("带入自由版图")).to_be_checked()
        resize(320)
        button("查看配件预览").click()
        check(320)
        button("收起配件预览").click()
        sizes("reference")
        button("预览配件更改").click()
        button("确认写入配件").click()
        expect(page.locator(".board button")).to_have_count(3)
        button("撤销").click()
        expect(page.locator(".board button")).to_have_count(0)
        button("重做").click()
        expect(page.locator(".board button")).to_have_count(3)
        edit("本地营地","每轮补给")
        saved()
        switch("远征营地")
        field("选择配件").select_option(label="营地")
        edit("山间营地","每轮补给 2")
        library()
        button("发布配件新版").click()
        publish("确认发布配件 v2")
        close()
        switch("营地扩展")
        library()
        expect(field("带入自由版图")).not_to_be_checked()
        field("带入自由版图").check()
        button("预览配件更改").click()
        expect(button("确认写入配件")).to_be_disabled()
        button("返回调整").click()
        field("带入自由版图").uncheck()
        button("预览配件更改").click()
        expect(page.locator(".pForm")).to_contain_text("本地营地")
        expect(page.locator(".pForm")).to_contain_text("每轮补给 2")
        sizes("update")
        if portable: resize(360)
        button("确认写入配件").click()
        resize(1366)
        saved()
        d=json.loads(download("导出 JSON"))
        changed=next(t for t in d["atlas"]["tiles"] if t["title"]=="本地营地")
        assert changed["text"]=="每轮补给 2" and changed["partLink"]["version"]==2
        assert len(d["atlas"]["free"]["objects"])==3
        library()
        button("解除配件引用").click()
        button("确认解除配件引用").click()
        saved()
        assert not any(t.get("partLink") for t in json.loads(download("导出 JSON"))["atlas"]["tiles"])
        page.reload()
        page.locator(".splash:not(.loading)").wait_for()
        page.locator(".intro input[type=file]").set_input_files(dict(name="outpost.part.json",mimeType="application/json",buffer=payload))
        expect(page.locator(".parts150 .report")).to_contain_text("独立副本")
        button("确认存入配件").click()
        button("预览配件更改").click()
        button("确认并新建配件稿").click()
        expect(page.locator(".board button")).to_have_count(3)
        saved()
        # Starting from a grid with no free board must still take a single undo.
        button("新建或打开文档").click()
        page.locator(".tasks .parts button").last.click()
        before=json.loads(download("导出 JSON"))["atlas"]["tiles"]
        library()
        field("带入自由版图").uncheck()
        button("预览配件更改").click()
        button("确认写入配件").click()
        saved()
        assert len(json.loads(download("导出 JSON"))["atlas"]["tiles"])==len(before)+2
        button("撤销").click()
        assert json.loads(download("导出 JSON"))["atlas"]["tiles"]==before
        assert not errors,errors
        print(tag,"part collection, free map, reference, protected edits, undo/redo, import, independent copy and detach OK",flush=True)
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
