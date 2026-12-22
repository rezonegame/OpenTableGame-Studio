"""Run after both builds. The browser profiles and local libraries are temporary."""
import json
from playwright.sync_api import sync_playwright, expect
from urllib.parse import urlsplit
from audit115 import MEASURE, ROOT, TOOLS

OUT = ROOT / "output" / "behavior150"
OUT.mkdir(exist_ok=True, parents=True)

def exercise(browser, portable):
    tag = "portable" if portable else "desktop"
    page = browser.new_page(viewport={"width":1366, "height":850}, has_touch=True)
    page.set_default_timeout(24000)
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

    def sizes(stage):
        for w in (721,720,360,320,1366):
            page.set_viewport_size(dict(width=w,height=850))
            page.evaluate("new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)))")
            shot(f"{stage}-{w}")
            q=MEASURE.replace("querySelectorAll(q)","querySelectorAll('.assetDesk :is('+q+')')").replace("'html','.docTabs','.workspace','main'","'.assetDesk','.assetBody','.behaviors'")
            result=page.evaluate(q,44 if w<=900 else 24)
            for k in ("clipped","blocked","overflow","small"):
                assert not result[k], (w,k,result[k][:6])

    def download(name):
        with page.expect_download() as job: button(name).click()
        return job.value.path().read_bytes()

    def saved():
        page.locator('.status[data-state="已自动保存"]').wait_for()

    def opened():
        page.locator("dialog.assetDesk[open] .behaviors").wait_for()

    def closed():
        page.locator("dialog.assetDesk").wait_for(state="detached")

    try:
        page.route("**/*",serve)
        page.context.set_offline(portable)
        page.goto((ROOT / "portable/index.html").as_uri() if portable else "http://localhost/index.html")
        button("创意原型").click()
        button("设计牌组").click()
        button("试发手牌").click()
        button("创建独立原型").click()
        page.locator(".felt").wait_for()
        tool("机制编排")
        page.locator(".seq").get_by_role("button",name="行为资产",exact=True).click()
        opened()
        button("存为行为资产").click()
        field("行为名称").fill("跨过险桥 · 先得分还是先留出安全余量")
        field("选取行动 加固").check()
        field("选取行动 飞跃").check()
        sizes("pick")
        button("核对行为").click()
        expect(page.locator(".behaviors .phase")).to_contain_text("飞跃")
        button("确认存入行为").click()
        expect(page.locator(".behaviors [role=status]")).to_contain_text("已存入")
        data=download("导出行为")
        file=json.loads(data)
        assert file["format"]=="otgs.behavior/1" and len(file["entry"]["behavior"]["script"]["phases"][0]["moves"])==2
        button("关闭个人资料库").click()
        closed()
        button("新建或打开文档").click()
        page.locator(".tasks .parts button").first.click()
        field("文档名").fill("港口扩展")
        tool("机制编排")
        button("试用交易机制").click()
        page.locator(".seq").get_by_role("button",name="行为资产",exact=True).click()
        opened()
        field("映射资源 得分").select_option(label="沿用 声望")
        sizes("map")
        button("预览行为").click()
        expect(page.locator(".behaviors .phase")).to_contain_text("声望")
        expect(page.locator(".behaviors .review")).to_contain_text("占位牌")
        sizes("review")
        if portable: page.set_viewport_size(dict(width=320,height=850))
        button("确认写入行为").click()
        closed()
        page.set_viewport_size(dict(width=1366,height=850))
        saved()
        doc=json.loads(download("导出 JSON"))
        s=doc["sequence"]
        assert len(s["phases"])==3 and len(s["resources"])==4
        assert s["phases"][2]["moves"][1]["effects"][0]["id"]==s["resources"][2]["id"]
        assert sum(p["n"] for p in doc["items"] if p.get("pile")=="行动牌")==18
        button("撤销").click()
        saved()
        old=json.loads(download("导出 JSON"))
        assert len(old["sequence"]["phases"])==2 and not any(p.get("pile")=="行动牌" for p in old["items"])
        button("重做").click()
        saved()
        assert len(json.loads(download("导出 JSON"))["sequence"]["phases"])==3
        page.reload()
        page.locator(".splash:not(.loading)").wait_for()
        page.locator(".intro input[type=file]").set_input_files(dict(name="bridge.behavior.json",mimeType="application/json",buffer=data))
        opened()
        expect(page.locator(".behaviors [role=status]")).to_contain_text("已在个人库")
        button("预览行为").click()
        button("确认新建作品").click()
        closed()
        saved()
        new=json.loads(download("导出 JSON"))
        assert len(new["sequence"]["phases"])==1 and len(new["sequence"]["floors"])==1
        assert not errors,errors
        print(tag, "action selection, mapping, copies, placeholders, undo/redo, reimport and new game OK",flush=True)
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
