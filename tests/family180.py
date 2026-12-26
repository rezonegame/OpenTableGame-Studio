"""Offline interaction checks for both Studio builds. Build both variants first."""
from playwright.sync_api import sync_playwright, expect
import json
import os
from pathlib import Path
from urllib.parse import urlsplit
from audit115 import MEASURE, ROOT

OUT = ROOT / "output" / "release180"
OUT.mkdir(exist_ok=True, parents=True)

def exercise(browser, portable, exchange=None):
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

        def snap(name, scroll=True):
            for w in (1366,790,791,360,320):
                page.set_viewport_size(dict(width=w,height=812))
                if scroll and page.locator("dialog.familyDesk[open]").count():
                    page.locator(".fdBody").evaluate("e=>e.scrollTop=0")
                page.evaluate("new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)))")
                if w in (1366,320,360):shot(name+"-"+str(w))
                box="dialog.familyDesk"
                q=MEASURE.replace("querySelectorAll(q)","querySelectorAll('"+box+" :is('+q+')')").replace("'html','.docTabs','.workspace','main'","'html','.fdBody','.fdSide','.fdDetail','.familyDesk'")
                audit=page.evaluate(q,44)
                for k in ("clipped","blocked","overflow","small"):
                    assert not audit[k], (name,w,k,audit[k][:6])
            page.set_viewport_size(dict(width=1366,height=812))

        def imp(data,name="Harbor.family.json"):
            page.locator(".intro input[type=file]").set_input_files(dict(name=name,mimeType="application/json",buffer=data))

        def click(s):
            button(s).click()

        modal=page.locator("dialog.familyDesk")
        root=page.locator(".fdDetail")
        conflict=page.locator(".conflictReview article").filter(has_text="共享价格")
        if exchange=="prior":
            data=json.loads((ROOT/"docs/examples/frost-balance.json").read_bytes())
            data["tool"]=1
            imp(json.dumps(data).encode(),"frost.json")
            click("游戏家族")
            field("家族名称").fill("霜轨救援")
            click("建立家族副本")
            click("打开基础稿")
            price=field("交易价格 · 金币")
            price.fill("4")
            price.blur()
            click("游戏家族")
            click("试装基础稿新改动")
            report=download("导出报告").decode()
            assert "含当前改动" in report and "共享价格 · 2 → 基础版新改动 4" in report,report[:500]
            click("仅基础版")
            base=json.loads(download("导出家族包"))["games"][0]
            assert json.loads(base["family"]["lock"])["price"]==2 and base["price"]==4
            assert not base["plays"] and not errors,errors
            print(tag,"prior game to family, isolated locked price 2 vs current 4 OK",flush=True)
            return
        if exchange=="example":
            imp((ROOT/"docs/examples/harbor.family.json").read_bytes())
            click("导入 10 份草稿")
            page.locator(".fdRecipes select").select_option(label="雾港集市 · 联合航线")
            expect(modal).to_contain_text("已复现")
            expect(conflict.locator('[aria-pressed=true]')).to_contain_text("风暴季")
            click("编辑 风暴季")
            price=field("交易价格 · 金币")
            price.fill("5")
            price.blur()
            click("游戏家族")
            page.locator(".fdRecipes select").select_option(label="雾港集市 · 联合航线")
            expect(modal).to_contain_text("旧选择已暂停")
            expect(button("另存组合稿")).to_have_count(0)
            click("打开已存稿件")
            doc=export()
            assert doc["price"]==3 and not errors,errors
            print(tag,"10-game example imported, stale choices blocked and earlier mix preserved OK",flush=True)
            return
        if exchange:
            imp(exchange)
            click("导入 6 份草稿")
            page.locator(".fdRecipes select").select_option(index=1)
            expect(modal).to_contain_text("已复现")
            expect(conflict.locator('[aria-pressed=true]')).to_contain_text("风暴季")
            click("打开已存稿件")
            page.locator(".docTabs").wait_for()
            doc=export()
            assert doc['price']==3 and doc["family"]["kind"]=="mix"
            assert sum(p['n'] for p in doc['items'] if p['kind']=='card')==8
            print(tag,"cross-build family import, replay decisions and combined price/print count OK",flush=True)
            return
        click("游戏家族")
        snap("entry")
        click("试用雾港集市")
        click("导入 5 份草稿")
        expect(conflict).to_have_count(1,timeout=15000)
        expect(button("另存组合稿")).to_have_count(0)
        pristine=download("导出家族包")
        snap("conflict")
        page.set_viewport_size(dict(width=320,height=812))
        button("处理 1 项").tap()
        shot("phone-resolution")
        conflict.locator('[data-source=base]').tap()
        expect(button("另存组合稿")).to_be_visible()
        conflict.locator(".cancelResolution").tap()
        page.set_viewport_size(dict(width=1366,height=812))
        click("仅基础版")
        click("启用 灯塔特典")
        expect(root).to_contain_text("需要同时启用")
        click("补齐所需成员")
        expect(button("另存组合稿")).to_be_visible()
        click("启用 远洋商会")
        expect(root).to_contain_text("不能同时启用")
        snap("blocked")
        click("仅基础版")
        assert pristine==download("导出家族包")
        click("启用 自由港")
        click("启用 风暴季")
        conflict.locator(".resolution button").filter(has_text="风暴季").click()
        expect(button("另存组合稿")).to_be_visible()
        page.locator(".frSingles summary").click()
        page.locator(".frSingle button").first.click()
        expect(page.locator(".frSingle button").first).to_contain_text("恢复采用")
        page.locator(".frSingle button").first.click()
        page.locator(".frSingles summary").click()
        page.locator(".frProfile button").first.click()
        report=download("导出报告").decode()
        assert "共享价格" in report and "风暴季" in report and "8 张牌" in report
        snap("ready")
        click("另存组合稿")
        field("组合稿名称").fill("雾港集市 · 双港联合纸样")
        click("保存并打开")
        page.locator(".docTabs").wait_for()
        doc=export()
        assert doc["family"]["kind"]=="mix" and doc["price"]==3 and len(doc["family"]["recipe"]["choices"])==1
        click("游戏家族")
        expect(modal).to_contain_text("已复现",timeout=12000)
        shared=download("导出家族包")
        assert len(json.loads(shared)["games"])==6
        (OUT/(tag+"-harbor.json")).write_bytes(shared)
        click("＋ 新建成员")
        field("作品名称").fill("新作 · 飞渡极北群岛的领航者与冬季航线")
        field("成员类型").select_option("series")
        field("继承自").select_option(index=1)
        field("风暴季 的组合条件").select_option("need")
        snap("new-member")
        click("创建并编辑")
        expect(modal).to_have_count(0,timeout=15000)
        child=export()
        assert child["family"]["kind"]=="series" and len(child["family"]["requires"])==1
        click("游戏家族")
        click("调整本稿关系")
        field("风暴季 的组合条件").select_option("omit")
        click("保存关系")
        expect(modal).to_contain_text("本稿关系已更新")
        click("关闭游戏家族")
        assert export()["family"]["excludes"]==child["family"]["requires"]
        click("撤销")
        assert export()["family"]["requires"]==child["family"]["requires"]
        assert not errors,errors
        print(tag,"all 5 roles, preview isolation, conflict, dependency, exclusion, re-open, edit & undo OK",flush=True)
        return shared
    except Exception:
        print(errors,flush=True)
        shot("family-failure")
        raise
    finally:
        page.close()

if __name__=="__main__":
    with sync_playwright() as pw:
        browser=pw.chromium.launch(channel="msedge",headless=True)
        if not os.environ.get("STUDIO_HTML"):
            desktop=exercise(browser,False)
        mobile=exercise(browser,True)
        if not os.environ.get("STUDIO_HTML"):
            exercise(browser,True,desktop)
            exercise(browser,False,mobile)
        for mode in ["prior","example"]:
            exercise(browser,True,mode)
            if not os.environ.get("STUDIO_HTML"):
                exercise(browser,False,mode)
        browser.close()
