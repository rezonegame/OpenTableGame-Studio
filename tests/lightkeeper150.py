"""Offline interaction checks for both Studio builds. Build both variants first."""
from playwright.sync_api import sync_playwright, expect
import fitz, json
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

    def shot(name):
        page.screenshot(path=OUT / (tag+"-"+name+".png"))

    def tool(name):
        button("切换组件").click()
        page.locator("dialog[open] .directory").get_by_text(name,exact=True).first.click()
        page.locator(dict(TOOLS)[name]).first.wait_for()

    try:
        page.route("**/*",serve)
        page.context.set_offline(portable)
        page.goto((ROOT / "portable/index.html").as_uri() if portable else "http://localhost/index.html")

        sample=ROOT / "docs/examples/lightkeeper.json"
        page.locator(".intro input[type=file]").set_input_files(sample)
        page.locator(".seq").wait_for()
        button("回合推演").click()
        button("局内回放").click()
        button("上一步").click()
        button("验证下一步").click()
        expect(page.locator(".replay")).to_contain_text("全员失败")
        expect(button("从此步继续")).to_be_visible()
        shot("beacon")
        button("关闭推演检查").click()
        tool("制作清单")
        with page.expect_download(timeout=45000) as job:
            button("板块与版图 PDF").click()
        pdf=OUT / (tag+"-beacon.pdf")
        job.value.save_as(pdf)
        with fitz.open(pdf) as panels:
            assert len(panels)>=2
            for i,sheet in enumerate(panels):
                sheet.get_pixmap(matrix=fitz.Matrix(1.35,1.35)).save(OUT / (tag+"-sheet-"+str(i)+".png"))
        tool("板块与版图")
        shot("beacon-work")
        with page.expect_download() as job:button("导出 JSON").click()
        data=json.loads(job.value.path().read_bytes())
        assert len(data["sequence"]["run"]["choices"])==8
        assert len(data["atlas"]["tiles"])==2
        assert not errors,errors
        print(tag,"lightkeeper, historical loss check, board PDF and unaltered 8 steps OK",flush=True)
    except Exception:
        shot("beacon-failure")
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
