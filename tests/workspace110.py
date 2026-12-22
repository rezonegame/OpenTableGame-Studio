"""Isolated 1.1 smoke. Pass --release to test dist and portable in disposable contexts."""
from pathlib import Path
import re, json, sys
from playwright.sync_api import sync_playwright

root = Path(__file__).resolve().parents[1] / "output" / "1.1-preview"
prefix = "otgs.preview.1.1.0-dev.1:"
screens = root / "screens"
release = "--release" in sys.argv
if release:
    root = Path(__file__).resolve().parents[1]
    screens = root / "output" / "release120"
desktop = root / ("dist" if release else "desktop")
html = root / ("portable/index.html" if release else "Studio-1.1-preview.html")
screens.mkdir(exist_ok=True,parents=True)


def iteration(p,hit,go,shot):
    go("设计方法")
    hit("用此方法练习")
    answer=p.get_by_label("练习回答",exact=True)
    answer.fill("维修是否有足够齿轮？")
    shot("method")
    hit("带到实验室")
    hit("专项分析")
    p.locator("#labAnalysis[open]").wait_for()
    p.get_by_label("试算名称",exact=True).fill("雪原救援")
    hit("带到桌面试摆")
    p.locator(".goalPreview summary").click()
    assert "维修是否有足够齿轮" in p.locator(".goalPreview").inner_text()
    assert "骰子分布" in p.locator(".goalPreview").inner_text()
    hit("调整摆件")
    p.get_by_label("摆件名称",exact=True).fill("齿轮仓")
    hit("完成编辑")
    hit("随手记")
    p.get_by_label("试摆观察",exact=True).fill("第四轮库存断供")
    hit("资源不足")
    p.get_by_label("试摆轮次 · 0 表示开局",exact=True).fill("4")
    hit("暂存关闭")
    p.wait_for_function("document.querySelector('.status').innerText.includes('已自动保存')")
    p.reload()
    p.locator(".resumeDraft").first.click()
    hit("续写记录")
    assert p.get_by_label("试摆观察",exact=True).input_value()=="第四轮库存断供"
    hit("保存记录")
    p.locator(".trialSteps").get_by_text("试玩记录",exact=True).click()
    query=p.get_by_label("搜索试玩记录",exact=True)
    query.fill("断供")
    p.get_by_label("筛选记录来源").select_option(label="虚拟试摆")
    p.get_by_label("筛选记录分类").select_option(label="资源不足")
    p.get_by_label("筛选记录轮次").select_option("4")
    assert p.locator(".observations article").count()==1
    p.keyboard.press("F8")
    hit("查看反馈 · 2")
    shot("feedback")
    p.locator(".observations article").get_by_text("转化与预览",exact=True).click()
    hit("确认写入")
    p.locator(".memo.active").first.wait_for()
    hit("返回试玩记录")
    hit("继续验证")
    assert p.locator(".issuePick").input_value()
    assert "维修是否有足够齿轮" in p.get_by_label("试玩笔记",exact=True).input_value()
    p.get_by_label("记录分类",exact=True).select_option(label="平衡问题")
    hit("记录本轮")
    hit("清除筛选")
    with p.expect_download() as dl:
        hit("导出试玩复盘")
    assert "第四轮库存断供" in dl.value.path().read_text(encoding="utf-8-sig")
    p.keyboard.press("F8")
    p.locator(".trialSteps").get_by_text("设计方法",exact=True).click()
    assert answer.input_value()=="维修是否有足够齿轮？"


def production(p,hit,go,shot):
    import fitz
    def pdf(name,pages=None):
        with p.expect_download() as dl:
            hit(name)
        with fitz.open(stream=dl.value.path().read_bytes(),filetype="pdf") as doc:
            assert len(doc)>0
            if pages: assert len(doc)==pages
            for page in doc:
                assert abs(page.rect.width*25.4/72-210)<0.2
                assert abs(page.rect.height*25.4/72-297)<0.2
            return len(doc)
    go("板块与版图")
    hit("＋ 新建板块")
    hit("快速编辑")
    name=p.get_by_label("快速编辑配件名",exact=True)
    name.fill("雪原")
    hit("完成编辑")
    hit("格位 2")
    hit("格位 3")
    assert "放置 2 处" in p.locator(".partStrip").inner_text()
    hit("六角版图")
    hit("方形版图")
    assert p.locator(".map img").count()==2
    shot("grid")
    p.keyboard.press("F8")
    pdf("单件试印",1)
    hit("自由版图与配件")
    hit("＋ 玩家面板")
    hit("快速编辑")
    name.fill("工程师")
    hit("完成编辑")
    hit("放到版图")
    assert "另印 2 件" in p.locator(".partStrip").inner_text()
    shot("part")
    hit("查看制作清单 ↗")
    hit("补打估算")
    p.locator(".paperPlan summary").filter(has_text="320").click()
    p.locator(".mapGrid button").filter(has_text="第 2 页").first.click()
    field=p.get_by_label("补打页码",exact=True)
    assert field.input_value()=="2"
    hit("补打第 1 页")
    assert field.input_value()=="1,2"
    hit("补打第 1 页")
    shot("pages")
    pdf("导出所选版图页 PDF",1)
    assert not p.locator("#kitRuns").count()
    row=p.locator("#kitBoards .row").filter(has_text="雪原")
    assert "铺设 2 格" in row.inner_text()
    row.click()
    p.wait_for_function("document.activeElement?.getAttribute('aria-label')==='格位 2'")
    hit("返回制作清单")
    field.wait_for()
    assert p.get_by_role("button",name="补打估算",exact=True).get_attribute("aria-pressed")=="true"
    assert field.input_value()=="2"
    p.keyboard.press("F8")
    shot("list")
    assert pdf("板块与版图 PDF")>=4
    p.locator("#kitRuns").wait_for(state="attached")
    assert "待制作 1 件" in row.inner_text()
    hit("确认板块与版图制齐")
    assert "已备齐" in row.inner_text()
    hit("补打估算")
    assert "版图 0 页" in p.locator(".paperPlan").inner_text()


def run(browser, portable, width, full, imported=None):
    p = browser.new_page(viewport={"width":width, "height":860}, has_touch=width<900)
    p.set_default_timeout(12000)
    errors = []
    p.on("pageerror", lambda error: errors.append(str(error)))
    p.on("dialog", lambda d: d.accept())
    def route(r):
        url = r.request.url
        if url.startswith("http://localhost/"):
            asset = (desktop / url.split("localhost/")[1].split("?")[0]).resolve()
            assert (desktop) in asset.parents
            r.fulfill(path=asset)
        elif url.startswith(("file:", "data:", "blob:")):
            r.continue_()
        else:
            errors.append(url)
            r.abort()
    p.route("**/*",route)
    if portable:
        p.context.set_offline(True)
    if not release:
        p.add_init_script("""localStorage.setItem('otgs.space', 'rc1-marker');
        localStorage.setItem('otgs.v1:rc1', 'do-not-touch');""")
    url = html.as_uri() if portable else "http://localhost/index.html"
    tag=("portable" if portable else "desktop")+str(width)
    def shot(name):
        assert p.evaluate("document.documentElement.scrollWidth <= innerWidth"),(name, width)
        p.screenshot(path=screens / (tag+"-"+name+".png"))
    def hit(name):
        t=p.get_by_role("button",name=name,exact=True).first
        if width<900: t.tap()
        else: t.click()
    def go(name):
        if width<900: hit("切换组件")
        else: p.locator("header .quick").click()
        p.locator("dialog[open] .directory").get_by_text(name,exact=True).first.click()
        p.locator("nav button[aria-current]").filter(has_text=name).first.wait_for(state="attached")
    try:
        p.goto(url)
        p.locator(".launch .splash:not(.loading)").wait_for()
        assert not p.locator(".caution").count()
        shot("home")
        if imported:
            p.locator(".intro input[type=file]").set_input_files({
                "name":"transfer.json","mimeType":"application/json","buffer":imported})
            p.locator(".workspace").wait_for()
            with p.expect_download() as dl:
                hit("导出 JSON")
            original=json.loads(imported)
            copy=json.loads(dl.value.path().read_bytes().decode("utf-8-sig"))
            assert original["id"]!=copy["id"]
            for key in ["items","rules","sequence","setup","plays","table","playDraft","tool","atlas","exercises","playTag","playRound"]:
                assert original.get(key)==copy.get(key),key
            if release:
                assert not copy["tileMade"] and original["tileMade"]
                assert copy["runs"]==[dict(r,archive=True) for r in original["runs"]]
            assert len(copy["items"])>=2 and copy["plays"]
            print("JSON exchange verified",tag,flush=True)
            p.keyboard.press("Control+o")
            p.locator(".tasks button").first.wait_for()
        p.locator(".tasks button").first.click()
        p.get_by_label("便签标题",exact=True).fill("雪地工程师")
        p.get_by_label("便签正文",exact=True).fill("维修消耗减少一枚齿轮")
        p.keyboard.press("Control+Enter")
        p.locator(".memo").first.wait_for()
        shot("board")
        if release:
            hit("放大画板")
            hit("缩小画板")
            p.locator(".floating").get_by_text("查找",exact=True).click()
            p.get_by_label("搜索画板",exact=True).fill("齿轮")
            p.locator(".boardFinder>button").first.click()
            assert p.locator(".memo.active").count()==1
        assert p.locator("nav [aria-current]").get_attribute("aria-label")=="灵感画板"
        assert p.locator("nav button[aria-label='卡牌设计']").count()==0
        if full:
            p.keyboard.press("Control+k")
            q=p.get_by_label("搜索命令或草稿")
            shot("tools")
            q.fill("构思画板")
            assert p.locator(".manager .cmd b").first.inner_text()=="灵感画板"
            p.keyboard.press("Escape")
            n=p.locator(".memo").first
            n.focus()
            n.press("Alt+Enter")
            p.locator("dialog[open]").get_by_text("取消",exact=True).click()
            assert p.locator(".memo").count()==1
            p.locator(".floating").get_by_text("转为卡牌",exact=True).click()
            p.locator("dialog[open]").get_by_text("取消",exact=True).click()
            if width<900:
                rect=n.bounding_box()
                session=p.context.new_cdp_session(p)
                point={"x":rect["x"]+25,"y":rect["y"]+16}
                session.send("Input.dispatchTouchEvent",{"type":"touchStart","touchPoints":[point]})
                p.locator("dialog[open][aria-label='转化与预览']").wait_for()
                session.send("Input.dispatchTouchEvent",{"type":"touchEnd","touchPoints":[]})
                session.detach()
            else:
                n.click(button="right")
            hit("确认写入")
            p.locator(".galleryPage").wait_for()
            assert p.locator("nav button[aria-label='固定到当前作品']").count()==1
            hit("返回灵感画板")
            assert p.locator(".memo.active:not(.isCard)").count()==1
            go("卡牌设计")
            hit("撤销")
            p.locator(".memo").first.wait_for()
            assert p.locator(".memo").count()==1
            assert not p.locator(".journey button").count()
            go("板块与版图")
            hit("返回灵感画板")
            hit("重做")
            p.locator(".galleryPage").wait_for()
            go("灵感画板")
            assert p.locator(".memo").count()==2
            go("卡牌设计")
            if width<900: hit("收放导航")
            hit("固定到当前作品")
            if width<900: hit("收放导航")
            p.keyboard.press("Control+k")
            p.locator(".manager .tabs").get_by_text("工作空间",exact=True).click()
            p.locator(".manager button").get_by_text("全部组件",exact=True).click()
            p.keyboard.press("Escape")
            assert p.locator("nav button[aria-label='规则书']").count()==0
            if release:
                if width>=900: p.locator("button.playing").first.dblclick()
                else: hit("快速编辑")
                name=p.get_by_label("快速编辑卡名",exact=True)
                name.fill("雪地工程师 II")
                p.keyboard.press("F8")
                assert name.input_value()=="雪地工程师 II"
                shot("card")
                p.keyboard.press("F8")
                hit("完成编辑")
                with p.expect_download() as proof:
                    hit("单卡试印")
                assert proof.value.path().read_bytes().startswith(b"%PDF")
            p.locator("main").get_by_text("批量调整",exact=True).first.click()
            p.locator("main .toolTitle").filter(has_text="批量设计").wait_for()
            if release:
                hit("全选结果")
                hit("各加 1 张")
                count=p.get_by_label("基础数量",exact=True).first
                before=int(count.input_value())
                shot("batch")
                assert p.locator(".batchGrid").evaluate("e=>e.scrollWidth<=e.clientWidth+1")
                p.locator("main .line").get_by_text("卡牌设计",exact=True).first.click()
                p.locator("main").get_by_text("批量调整",exact=True).first.click()
                assert p.locator(".batchGrid input[type=checkbox]").first.is_checked()
                p.keyboard.press("F8")
                hit("确认调整")
                assert int(count.input_value())==before+1
                p.keyboard.press("F8")
                hit("撤销")
                p.get_by_text("确认调整",exact=True).wait_for()
                assert int(count.input_value())==before
                hit("重做")
                assert int(count.input_value())==before+1
                assert not p.get_by_text("确认调整",exact=True).count()
            p.locator("main [data-studio='开局配置']").click()
            p.locator("main [data-studio='起手概率']").click()
            p.locator("#odds").wait_for()
            assert p.get_by_label("抽取张数",exact=True).last.input_value()==(str(before+1) if release else "1")
            p.locator("main [data-studio='起手概率带到试玩']").click()
            notes=p.locator("main textarea").filter(visible=True)
            assert any("待验证" in v.input_value() for v in notes.all())
            go("机制编排")
            if release:
                p.locator("main .line").get_by_text("开局配置",exact=True).first.click()
                source=p.locator("select[data-jump=hand]")
                source.select_option("主牌堆")
                assert "还差 2 张" in p.locator(".dealResult").inner_text()
                start=p.get_by_label("起始手牌",exact=True)
                start.fill("1")
                start.press("Tab")
                assert "发完剩 0 张" in p.locator(".dealResult").inner_text()
                shot("opening")
                p.locator("main .tabs button").nth(1).click()
                assert source.input_value()==""
                p.locator("main .tabs button").first.click()
                assert start.input_value()=="1"
                p.locator("main .line").get_by_text("规则书",exact=True).first.click()
                hit("添加章节")
                chapter=p.get_by_label("章节正文",exact=True)
                chapter.fill("前后")
                chapter.evaluate("e=>e.setSelectionRange(1,1)")
                p.keyboard.press("F8")
                p.get_by_label("插入卡牌文字副本",exact=True).select_option(index=1)
                assert chapter.input_value().startswith("前雪地工程师 II") and chapter.input_value().endswith("后")
                p.keyboard.press("F8")
                chapter.evaluate("e=>e.setSelectionRange(0,1)")
                p.locator("main [data-studio='推演机制']").click()
            hit("试用交易机制")
            if release:
                assert "每人 1 张" in p.locator(".seq .context").inner_text()
                shot("sequence")
                assert p.locator(".mechanismSummary span").last.bounding_box()["height"]<55
                p.keyboard.press("F8")
                profile=p.get_by_label("快速切换开局",exact=True)
                profile.select_option("1")
                assert "每人 1 张" not in p.locator(".seq .context").inner_text()
                profile.select_option("0")
                p.keyboard.press("F8")
                hit("返回规则书")
                chapter.wait_for()
                assert chapter.evaluate("e=>[e.selectionStart,e.selectionEnd]")==[0,1]
                p.locator("main [data-studio='推演机制']").click()
                hit("关联流程到规则书")
                p.locator(".copyDialog[open] button").filter(has_text="新章节").click()
                chapter.wait_for()
                assert chapter.input_value().endswith("[[流程]]")
                hit("返回机制编排")
            hit("写入规则")
            shot("rulecopy")
            p.locator(".copyDialog[open] button").filter(has_text="规则正文").click()
            assert "开局方案" in p.get_by_label("规则正文",exact=True).input_value()
            hit("返回机制编排")
            hit("写入规则")
            assert p.locator(".copyDialog[open] button:disabled").filter(has_text="已添加").count()
            p.keyboard.press("Escape")
            go("虚拟桌面")
            hit("按人数铺设")
            hit("随手记")
            p.get_by_label("试摆观察").fill("齿轮过少")
            shot("memo")
            hit("保存记录")
            hit("查看试玩记录")
            p.get_by_text(re.compile("齿轮过少")).first.wait_for()
            assert any("待验证" in v.input_value() for v in notes.all())
            if release:
                iteration(p,hit,go,shot)
                production(p,hit,go,shot)
            for title in ["设计方法","板块与版图","制作清单","灵感画板"]:
                go(title)
            p.keyboard.press("F8")
            p.locator(".workspace[data-focus]").wait_for()
            p.wait_for_function("document.querySelector('.status').innerText.includes('已自动保存')")
            p.reload()
            p.locator(".resumeDraft").first.click()
            p.locator(".workspace[data-focus]").wait_for()
            assert p.locator("nav button[aria-label='卡牌设计']").count()==1
            p.keyboard.press("F8")
            p.locator(".workspace:not([data-focus])").wait_for()
        go("规则书")
        p.locator(".rules").first.wait_for()
        shot("rules")
        shared=None
        if full:
            with p.expect_download() as dl:
                hit("导出 JSON")
            shared=dl.value.path().read_bytes()
            p.locator(".rules").first.fill("第一轮维修")
            p.locator(".rules").first.evaluate("(e)=>e.setSelectionRange(1,3)")
            p.keyboard.press("Control+k")
            p.locator("dialog[open] .directory").get_by_text("设计方法",exact=True).first.click()
            hit("返回规则书")
            assert p.locator(".rules").first.evaluate("(e)=>[e.selectionStart,e.selectionEnd]")==[1,3]
            p.keyboard.press("Control+o")
            p.locator(".tasks button").first.wait_for()
            p.locator(".tasks button").get_by_text("写规则",exact=True).first.click()
            assert p.locator("nav button[aria-label='卡牌设计']").count()==0
        if release:
            assert p.evaluate("Object.keys(localStorage).some(k=>k.startsWith('otgs.'))")
            assert not p.evaluate("Object.keys(localStorage).some(k=>k.startsWith('otgs.preview.'))")
        else:
            assert p.evaluate("localStorage.getItem('otgs.space')")== "rc1-marker"
            assert p.evaluate("localStorage.getItem('otgs.v1:rc1')")== "do-not-touch"
            assert p.evaluate("Object.keys(localStorage).some(k=>k.startsWith('"+prefix+"'))")
        assert not errors,errors
        print(tag,"OK",flush=True)
        return shared
    except Exception:
        print(tag, errors, ascii(p.locator('body').inner_text()[:150]),flush=True)
        p.screenshot(path=screens / "failure.png")
        raise
    finally:
        p.close()


if __name__=="__main__":
    with sync_playwright() as pw:
        browser=pw.chromium.launch(channel="msedge",headless=True)
        previous=None
        for portable,width,full in [(True,1366,True),(False,1366,True),(True,360,True),(True,320,False),(True,768,False),(False,1024,False)]:
            previous=run(browser,portable,width,full,previous if full else None)
        browser.close()
