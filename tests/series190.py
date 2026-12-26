"""Family upgrade, asset decisions, duplicate prevention and offline print package."""
from playwright.sync_api import sync_playwright, expect
import io, json, zipfile
import os
from pathlib import Path
from urllib.parse import urlsplit
from audit115 import MEASURE, ROOT

OUT = ROOT / "output" / "release190"
OUT.mkdir(exist_ok=True, parents=True)

def exercise(browser, portable, exchange=None):
    tag = "portable" if portable else "desktop"
    page = browser.new_page(viewport={"width":1366, "height":812}, has_touch=True)
    page.set_default_timeout(25000)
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
                    page.locator(".fdBody,.seriesPane,.seriesPage,.seriesPanel").evaluate_all("els=>els.forEach(e=>e.scrollTop=0)")
                page.evaluate("new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)))")
                if w in (1366,320,360):shot(name+"-"+str(w))
                box="dialog.familyDesk"
                q=MEASURE.replace("querySelectorAll(q)","querySelectorAll('"+box+" :is('+q+')')").replace("'html','.docTabs','.workspace','main'","'html','.fdBody','.fdSide','.fdDetail','.familyDesk','.seriesPane','.seriesPanel','.seriesPage'")
                audit=page.evaluate(q,44)
                for k in ("clipped","blocked","overflow","small"):
                    assert not audit[k], (name,w,k,audit[k][:6])
            page.set_viewport_size(dict(width=1366,height=812))

        def imp(data,name="Harbor.family.json"):
            page.locator(".intro input[type=file]").set_input_files(dict(name=name,mimeType="application/json",buffer=data))

        def click(s):
            if s in ("整套制作","扩展增补","修订替换"):
                modal.get_by_text(s,exact=True).click()
            else:
                button(s).click()

        modal=page.locator("dialog.familyDesk")
        root=page.locator(".fdDetail")
        conflict=page.locator(".conflictReview article").filter(has_text="共享价格")
        if exchange:
            imp(exchange)
            click("导入 5 份草稿")
            click("版本演进")
            expect(modal).to_contain_text("测试新版")
            expect(modal).to_contain_text("1.0 → 1.1")
            click("组合预演")
            click("启用 风暴季")
            expect(root).to_contain_text("4 → 3")
            assert not errors,errors
            print(tag,"cross-build migration, history and choices OK",flush=True)
            return

        imp((ROOT/"docs/examples/harbor.family.json").read_bytes())
        click("导入 10 份草稿")
        page.locator(".fdRecipes select").select_option(label="雾港集市 · 联合航线")
        expect(modal).to_contain_text("已复现")
        click("制作交付")
        stats=page.locator(".seriesNumbers b")
        expect(stats).to_have_text(["7","0","33","1"])
        snap("delta")
        click("整套制作")
        expect(stats).to_have_text(["8","32","0","0"])
        field("目标开局").select_option("multi")
        expect(stats.first).to_have_text("24")
        field("目标开局").select_option("")
        click("扩展增补")
        pkg=download("打包交付 ZIP")
        (OUT/(tag+"-harbor-print.zip")).write_bytes(pkg)
        with zipfile.ZipFile(io.BytesIO(pkg)) as z:
            assert z.testzip() is None
            assert set(z.namelist())=={"delivery.json","delivery.md","print/001-card.pdf"},z.namelist()
            info=json.loads(z.read("delivery.json"))
            assert info["format"]=="otgs.delivery/1" and info["totals"]==dict(print=7,buy=0,reuse=33,remove=1)
            assert info["lots"][0]["file"]=="print/001-card.pdf"
            assert z.read("print/001-card.pdf").startswith(b"%PDF")
            assert "替换重印" in z.read("delivery.md").decode()
        assert download("本批 PDF").startswith(b"%PDF")
        assert "打印 7 件" in download("导出清单").decode()
        print(tag,"ZIP with PDF, JSON and MD only; 7 vs 8 vs 24 prints OK",flush=True)
        click("返回预演")
        click("打开基础稿")
        price=field("交易价格 · 金币")
        price.fill("4")
        price.blur()
        click("游戏家族")
        click("版本演进")
        field("新版本名称").fill("1.1")
        field("版本说明").fill("测试新版 · 港口调价")
        click("带入 风暴季")
        expect(modal).to_contain_text("需要同时带入")
        click("补齐前置成员")
        snap("edition")
        for title in ("风暴季","自由港"):
            click("核对 "+title)
            expect(conflict).to_have_count(1)
            if title=="风暴季":snap("choice")
            conflict.locator(".resolution button").filter(has_text=title).click()
            click("返回版本概览")
        click("核对并另存")
        expect(modal).to_contain_text("另存 5 份设计")
        click("确认建立新版")
        expect(modal).to_contain_text("已另存 1.1",timeout=30000)
        data=download("导出家族包")
        (OUT/(tag+"-harbor-1.1.json")).write_bytes(data)
        games=json.loads(data)["games"]
        assert len(games)==5 and games[0]["price"]==4
        assert len(games[0]["family"]["history"])==1
        assert {g["title"]:g["price"] for g in games[1:]}=={"风暴季":3,"自由港":1,"灯塔特典":4,"远洋商会":4}
        click("制作交付")
        click("修订替换")
        expect(stats).to_have_text(["1","0","33","1"])
        snap("replace")
        click("版本演进")
        expect(modal).to_contain_text("测试新版")
        field("新版本名称").fill("1.0")
        expect(modal).to_contain_text("本系列已有这个版本")
        modal.get_by_text("查看 1.0",exact=False).first.click()
        page.locator(".fdRecipes select").select_option(label="雾港集市 · 联合航线")
        expect(modal).to_contain_text("已复现")
        print(tag,"member dependencies, independent editions, replacement and old decisions OK",flush=True)
        click("资产更新")
        field("更新目标").select_option(label="自由港 · 独立扩展")
        field("更新来源").select_option(label="风暴季 · 普通扩展")
        expect(modal).to_contain_text("双方都改过")
        snap("update")
        page.locator(".suRow").filter(has_text="共享价格").get_by_text("保留本稿").click()
        click("组合预演")
        click("资产更新")
        click("打开目标稿")
        expect(page.locator(".suRow").filter(has_text="共享价格").locator("button[aria-pressed=true]")).to_contain_text("保留本稿")
        click("应用 1 项更新")
        expect(modal).to_contain_text("已更新「自由港」")
        expect(modal).to_contain_text("近期更新")
        click("关闭游戏家族")
        updated=export()
        assert updated["price"]==1 and sum(i["kind"]=="card" for i in updated["items"])==4 and len(updated["family"]["updates"])==1
        click("撤销")
        original=export()
        assert original["price"]==1 and sum(i["kind"]=="card" for i in original["items"])==3 and not original["family"].get("updates")
        click("重做")
        assert sum(i["kind"]=="card" for i in export()["items"])==4
        assert not errors,errors
        print(tag,"sync from sibling, price override, protected local copies and undo-redo OK",flush=True)
        return data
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
        browser.close()
