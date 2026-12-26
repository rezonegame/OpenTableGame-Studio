"""Two local projects and a portable decision strategy. Run after both Studio builds."""
import json
from urllib.parse import urlsplit
from playwright.sync_api import sync_playwright, expect
from audit115 import MEASURE, ROOT

OUT = ROOT / "output" / "strategy170"
OUT.mkdir(parents=True, exist_ok=True)

def exercise(browser, portable):
    tag = "portable" if portable else "desktop"
    page = browser.new_page(viewport={"width":1366,"height":850}, has_touch=True)
    page.set_default_timeout(30000)
    errors = []
    page.on("pageerror", lambda e:errors.append(str(e)))
    def serve(route):
        url = urlsplit(route.request.url)
        if not portable and url.netloc == "localhost":
            path = (ROOT / "dist" / url.path.lstrip("/")).resolve()
            assert ROOT / "dist" in path.parents
            route.fulfill(path=path)
        elif url.scheme in ("file","data","blob"):
            route.continue_()
        else:
            errors.append(route.request.url)
            route.abort()
    def open_game(source):
        d=json.loads((ROOT/"examples/frost-rail.json").read_bytes())
        d["tool"]=11
        if source:
            s=dict(name="雪原向导",preset="reserve",points=6,reserve=4,bid=2,risk=3,action="购油",resource="燃料")
            d["arena"]=dict(seed=7,count=2,rotate=True,strategies=[s])
        else:
            d["title"]="海岛救援"
            d["sequence"]["phases"][1]["moves"][0]["name"]="补给"
            d["sequence"]["resources"][1]["name"]="淡水"
        page.locator(".intro input[type=file]").set_input_files(
            dict(name="game.json",mimeType="application/json",buffer=json.dumps(d).encode()))
        page.locator(".seq [data-studio=自动试玩]").click()
        page.locator(".arena").get_by_role("button",name="策略资产",exact=True).click()
        page.locator("dialog.assetDesk[open] .strategyAssets").wait_for()
    def button(name):
        return page.get_by_role("button",name=name,exact=True)
    def download(name):
        with page.expect_download() as job:button(name).click()
        return job.value.path().read_bytes()
    def check(name):
        q=MEASURE.replace("querySelectorAll(q)","querySelectorAll('.assetDesk :is('+q+')')").replace(
          "'html','.docTabs','.workspace','main'","'.assetDesk','.assetTabs','.assetBody','.strategyAssets'")
        for w in (1366,721,720,360,320):
            page.set_viewport_size(dict(width=w,height=850))
            page.evaluate("new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)))")
            if w in (320,1366):page.screenshot(path=OUT/(tag+"-"+name+str(w)+".png"))
            result=page.evaluate(q,44 if w<=900 else 24)
            for k in ("small","clipped","blocked","overflow"):
                assert not result[k],(tag,name,w,k,result[k][:6])
        page.set_viewport_size(dict(width=1366,height=850))
    try:
        page.route("**/*",serve)
        page.context.set_offline(portable)
        page.goto((ROOT/"portable/index.html").as_uri() if portable else "http://localhost/index.html")
        open_game(True)
        check("empty")
        button("存为策略资产").click()
        page.get_by_label("策略名称").fill("优先保留足够燃料的工程师")
        check("save")
        button("确认存入").click()
        status=page.locator(".strategyAssets [role=status]")
        expect(status).to_contain_text("已存入",timeout=15000)
        raw=download("导出策略")
        entry=json.loads(raw)["entry"]
        assert entry["strategy"]["model"]["action"]=="购油"
        button("移除此版本").click()
        button("确认移除").click()
        expect(status).to_contain_text("已移除")
        page.locator(".strategyAssets input[type=file]").set_input_files(
            dict(name="model.json",mimeType="application/json",buffer=raw))
        button("确认导入").click()
        expect(status).to_contain_text("已存入")
        button("关闭个人资料库").click()
        button("新建或打开文档").click()
        open_game(False)
        page.locator(".strategyAssets .source select").select_option("1")
        expect(button("预览应用到玩家 2")).to_be_disabled()
        check("missing")
        page.get_by_label("本稿偏好行动").select_option(label="补给")
        page.get_by_label("本稿偏好资源").select_option(label="淡水")
        check("mapped")
        button("预览应用到玩家 2").click()
        check("preview")
        if portable:page.set_viewport_size(dict(width=320,height=850))
        button("确认应用策略").tap()
        page.locator("dialog.assetDesk").wait_for(state="detached")
        page.set_viewport_size(dict(width=1366,height=850))
        expect(button("调整玩家 2 的策略")).to_contain_text(entry["name"],timeout=15000)
        page.locator('.status[data-state="已自动保存"]').wait_for()
        doc=json.loads(download("导出 JSON"))
        assert doc["arena"]["strategies"][1]==dict(entry["strategy"]["model"],action="补给",resource="淡水")
        button("撤销").click()
        expect(button("调整玩家 2 的策略")).not_to_contain_text(entry["name"])
        button("重做").click()
        expect(button("调整玩家 2 的策略")).to_contain_text(entry["name"])
        assert not errors,errors
        print(tag,"strategy collection, export, reimport, cross-game rebinding, seat, undo/redo and touch OK",flush=True)
    except Exception:
        page.screenshot(path=OUT/(tag+"-failure.png"))
        print(errors,flush=True)
        raise
    finally:
        page.close()

if __name__=="__main__":
    with sync_playwright() as pw:
        browser=pw.chromium.launch(channel="msedge",headless=True)
        for portable in (False,True):
            exercise(browser,portable)
        browser.close()
