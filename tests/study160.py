"""Offline interaction checks for both Studio builds. Build both variants first."""
from playwright.sync_api import sync_playwright, expect
import json
from urllib.parse import urlsplit
from audit115 import MEASURE, ROOT, TOOLS

OUT = ROOT / "output" / "release160"
OUT.mkdir(exist_ok=True, parents=True)

def exercise(browser, portable):
    tag = "portable" if portable else "desktop"
    page = browser.new_page(viewport={"width":1366, "height":812}, has_touch=True)
    page.set_default_timeout(15000)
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
        q = MEASURE.replace("querySelectorAll(q)","querySelectorAll('.study160 :is('+q+')')").replace("'html','.docTabs','.workspace','main'","'.study160','.studyBody'")
        result = page.evaluate(q,44 if width<=900 else 24)
        for k in ("clipped","blocked","overflow","small"):
            assert not result[k], (width,k,result[k][:6])

    try:
        page.route("**/*",serve)
        page.context.set_offline(portable)
        page.goto((ROOT / "portable/index.html").as_uri() if portable else "http://localhost/index.html")


        def download(name,p=page):
            with p.expect_download(timeout=45000) as job:
                p.get_by_role("button",name=name,exact=True).first.click()
            return job.value.path().read_bytes()

        def snap(name):
            for w in (1366,320,360,600,601):
                page.set_viewport_size(dict(width=w,height=812))
                page.evaluate("new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)))")
                shot(name+"-"+str(w))
                if page.locator("dialog.study160[open]").count():check(w)
                else:
                    assert page.evaluate("Array.from(document.querySelectorAll('html,main,.fieldDesk')).every(e=>e.scrollWidth<=e.clientWidth+1)"),w
            page.set_viewport_size(dict(width=1366,height=812))

        def ask(score,words):
            button("离线问卷").click()
            field("评分题").fill("我能自己决定何时派出救援列车。")
            form=download("导出问卷 HTML")
            path=OUT / (tag+str(score)+"-test.html")
            path.write_bytes(form)
            button("关闭问卷").click()
            guest=browser.new_page(viewport={"width":360,"height":780},offline=True)
            guest.goto(path.as_uri())
            guest.get_by_role("radio",name=str(score),exact=True).click()
            guest.locator("form textarea").first.fill(words)
            reply=download("保存回答",guest)
            guest.close()
            button("离线问卷").click()
            button("回收回答").click()
            page.locator(".questionnaire input[type=file]").set_input_files(
              {"name":"reply.json","mimeType":"application/json","buffer":reply})
            button("确认收录 1 份").click()
            expect(page.locator(".questionnaire")).to_have_count(0,timeout=20000)

        def export():
            return json.loads(download("导出 JSON"))
        data=json.loads((ROOT / "examples/frost-rail.json").read_bytes())
        data["title"]="霜轨救援 · 试玩示例（虚构反馈）"
        data["tool"]=5
        card=data["items"][2]
        page.locator(".intro input[type=file]").set_input_files(dict(name="frost.json",mimeType="application/json",buffer=json.dumps(data).encode()))
        page.locator(".playSession").wait_for()
        page.on("dialog",lambda d:d.accept())
        snap("free")
        tool("制作清单")
        download("全部 PDF · 仅卡牌")
        button("确认全部制作完成").click()
        tool("试玩记录")
        button("带入最近制作").click()
        button("设定目标").click()
        button("保存目标").click()
        expect(page.locator(".study160 [role=alert]")).to_contain_text("观察标准")
        field("目标名称").fill("让工程师不必等待队友指挥，也能在第二轮结束前独立决定是否出动救援列车")
        field("观察标准").fill("在第二轮结束前主动发起一次救援。")
        field("设计假设（可选）").fill("把行动时机印在牌面上，减少向主持人求助。")
        field("现场计数").check()
        field("观察行为").fill("独立救援")
        field("关联类型").select_option("card")
        field("关联对象").select_option(card["id"])
        page.locator(".targetEditor").scroll_into_view_if_needed()
        snap("goal")
        button("保存目标").click()
        field("试玩版本").fill("纸样 A")
        button("开始计时").click()
        button("新回合 0").click()
        button("记录 0 次").click()
        field("笔记类型").select_option("quote")
        field("发言角色").fill("工程师")
        field("试玩笔记").fill("我有燃料，但是现在就能出牌吗？")
        snap("live")
        button("记录本轮").click()
        button("结束并存档").click()
        ask(2,"看到燃料数量了，但不知道哪一步能救人。")
        page.locator(".observations article").filter(has_text="匿名问卷").first.get_by_role("button",name="作为依据").click()
        page.locator(".pickNotes label").filter(has_text="玩家原话").first.locator("input").check()
        field("修改理由").fill("玩家反复询问出牌时机，先只改这张牌上的说明。")
        field("下一步").fill("补打六张列车牌，第二局仍然不提示工程师。")
        field("同时修改原稿").check()
        newText="救援阶段打出此牌，交出 1 份燃料，获得 3 声望。"
        field("修改后的文字").fill(newText)
        expect(page.locator(".targetEditor")).to_contain_text("待印 6 张")
        page.locator(".targetEditor").scroll_into_view_if_needed()
        snap("decision")
        button("确认改稿并保存决策").click()
        expect(button("开始复测")).to_be_visible(timeout=10000)
        doc=export()
        assert len(doc["decisions"][0]["evidence"])==2 and doc["items"][2]["text"]==newText
        button("撤销").click()
        prev=export()
        assert not prev.get("decisions") and prev["items"][2]["text"]==card["text"] and len(prev["plays"])==3
        button("重做").click()
        expect(button("开始复测")).to_be_visible(timeout=12000)
        button("核对制作清单 ↗").click()
        download("仅补打 6 张")
        button("确认全部制作完成").click()
        tool("试玩记录")
        button("带入最近制作").click()
        field("试玩版本").fill("纸样 B")
        button("开始复测").click()
        button("新回合 0").click()
        button("观察加一").click()
        field("试玩笔记").fill("无需口头提示，工程师选择在第一轮主动出牌。")
        button("记录本轮").click()
        ask(4,"这局我看到救援阶段几个字就敢自己出牌了。")
        button("结束并存档").click()
        box=page.locator(".study160")
        expect(box).to_contain_text("2.0 / 5")
        expect(box).to_contain_text("4.0 / 5")
        expect(box).to_contain_text("未达标准")
        field("复测判断").select_option(label="有改善")
        field("判断依据").fill("本桌由零次变为一次。还需换一组新玩家，排除熟悉游戏的影响。")
        page.locator(".studyBody").evaluate("el=>el.scrollTop=0")
        snap("review")
        button("保存判断").click()
        expect(box).to_have_count(0)
        page.wait_for_function("document.querySelector('.status').innerText.includes('已自动保存')")
        page.reload()
        page.locator(".resumeDraft").first.click()
        button("复测对照").click()
        expect(box).to_contain_text("还需换一组新玩家")
        button("返回").click()
        report=download("导出试玩复盘").decode()
        for s in ["纸样 A","纸样 B","4.0 / 5","发起一次救援","还需换一组新玩家","修改前","修改后"]:
            assert s in report,s
        result=export()
        assert result["sessions"][1]["test"]["target"]["before"]["text"]==card["text"]
        assert result["sessions"][0]["test"]["target"]["before"]["text"]==newText
        assert result["sessions"][0]["batchIds"]!=result["sessions"][1]["batchIds"]
        assert len(result["forms"])==2 and len(result["decisions"][0]["reviews"])==1
        assert not errors,errors
        (OUT / (tag+"-frost.json")).write_text(json.dumps(result,ensure_ascii=False),encoding="utf8")
        (OUT / (tag+"-study.md")).write_text(report,encoding="utf8")
        print(tag,"two sessions, collection, selected sources, revise, undo/redo, six reprints, retest and report OK",flush=True)
    except Exception:
        shot("study-failure")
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
