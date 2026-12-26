"""Offline interaction checks for both Studio builds. Build both variants first."""
from playwright.sync_api import sync_playwright, expect
import json
import os
from pathlib import Path
from urllib.parse import urlsplit
from audit115 import MEASURE, ROOT, TOOLS

OUT = ROOT / "output" / "release170"
OUT.mkdir(exist_ok=True, parents=True)

def exercise(browser, portable, fallback=False):
    tag = "portable" if portable else "desktop"
    page = browser.new_page(viewport={"width":1366, "height":812}, has_touch=True)
    page.set_default_timeout(35000)
    errors = []
    workers=[]
    page.on('worker',lambda w:workers.append(w.url))
    if fallback:page.add_init_script('window.Worker = undefined')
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

    try:
        page.route("**/*",serve)
        page.context.set_offline(portable)
        page.goto((Path(os.environ.get('STUDIO_HTML',ROOT / 'portable/index.html')).resolve()).as_uri() if portable else "http://localhost/index.html")


        def download(name,p=page):
            with p.expect_download(timeout=45000) as job:
                p.get_by_role("button",name=name,exact=True).first.click()
            return job.value.path().read_bytes()

        def export():
            return json.loads(download("导出 JSON"))

        def snap(name, box=".arena"):
            for w in (1366,360,320,555,556):
                page.set_viewport_size(dict(width=w,height=812))
                page.evaluate("new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)))")
                if w in (1366,360,320):shot(name+"-"+str(w))
                q=MEASURE.replace("querySelectorAll(q)","querySelectorAll('"+box+" :is('+q+')')")
                audit=page.evaluate(q,44)
                for k in ("clipped","blocked","overflow","small"):
                    assert not audit[k], (name,w,k,audit[k][:6])
            page.set_viewport_size(dict(width=1366,height=812))

        data=json.loads((ROOT/"docs/examples/frost-study.json").read_bytes())
        data["tool"]=11
        page.locator(".intro input[type=file]").set_input_files(dict(name="frost.json",mimeType="application/json",buffer=json.dumps(data).encode()))
        button("自动试玩").click()
        if fallback:
            button("开始自动试玩").click()
            page.locator(".results").wait_for()
            assert not workers
            print(tag,"fallback without web workers OK",flush=True)
            return
        snap("start")
        button("调整玩家 1 的策略").click()
        field("策略名称").fill("燃料储备优先 · 在下一次寒潮前留出足够燃料为所有队伍供热")
        field("储备权重").press("End")
        field("储备资源").select_option(label="燃料")
        field("偏好行动").select_option(label="购油")
        snap("tune",".tune")
        button("应用策略").click()
        button("只改一项做对照").click()
        settings=page.locator(".arena details").first
        settings.locator("summary").click()
        field("取样组数").fill("1000")
        field("取样组数").blur()
        button("开始自动试玩").click()
        page.get_by_role("button",name="停止 · ").click()
        expect(page.locator(".arena")).to_contain_text("已停止")
        field("取样组数").fill("50")
        field("取样组数").blur()
        field("B 组数值").fill(str(data["price"]))
        field("B 组数值").blur()
        expect(button("开始自动试玩")).to_be_disabled()
        field("B 组数值").fill(str(data["price"]+1))
        field("B 组数值").blur()
        button("开始自动试玩").click()
        page.locator(".results").wait_for(timeout=60000)
        assert len(workers)>=2,workers
        snap("results")
        button("B · 查看变化").click()
        button("座位").click()
        expect(page.locator(".table").first).to_contain_text("较 A")
        button("行动机会").click()
        expect(page.locator(".arena")).to_contain_text("可选")
        button("看决策").click()
        expect(page.locator(".rationale")).to_be_visible()
        snap("decision",".replay")
        button("看结局").click()
        button("关闭推演检查").click()
        field("待验证问题").fill("燃料价格提高后，工程师是否更难独立救援？")
        report=download("导出平衡报告").decode()
        for label in ["B · 共享价格","A · 当前方案","玩家决策","选中","50 组","燃料价格提高"]: assert label in report,label
        button("存为模拟证据").click()
        button("查看试玩记录").click()
        page.locator(".playSession").wait_for()
        doc=export()
        assert doc["sequence"]==data["sequence"] and doc["price"]==data["price"]
        assert doc["arena"]["strategies"][0]["action"]=="购油"
        assert doc["plays"][0]["source"]=="simulation" and doc["plays"][0]["goalId"]==data["goalId"]
        assert len(doc["plays"])==len(data["plays"])+1
        assert not errors, errors
        (OUT/(tag+"-balance.md")).write_text(report,encoding="utf8")
        (OUT/(tag+"-balance.json")).write_text(json.dumps(doc,ensure_ascii=False),encoding="utf8")
        page.wait_for_function("document.querySelector('.status').innerText.includes('已自动保存')")
        page.reload()
        page.locator(".resumeDraft").first.click()
        tool("设计实验室")
        page.locator(".trialPath").get_by_text("自动试玩",exact=True).click()
        button("开始自动试玩").click()
        page.locator(".results").wait_for()
        field("待验证问题").fill("燃料价格提高后，工程师是否更难独立救援？")
        assert report==download("导出平衡报告").decode()
        print(tag,"offline crossover, A/B, tuning, stop, evidence, sample replay and reload OK",flush=True)
    except Exception:
        print(errors,flush=True)
        shot("arena-failure")
        raise
    finally:
        page.close()

if __name__=="__main__":
    with sync_playwright() as pw:
        browser=pw.chromium.launch(channel="msedge",headless=True)
        for portable in (False,True):
            if os.environ.get("STUDIO_HTML") and not portable:continue
            exercise(browser,portable)
            exercise(browser,portable,True)
        if not os.environ.get("STUDIO_HTML"):
            assert (OUT/"desktop-balance.md").read_bytes()==(OUT/"portable-balance.md").read_bytes()
        browser.close()
