"""Round-trip an anonymous survey with no server, first in Studio, then on a player's phone."""
import json
from urllib.parse import urlsplit
from playwright.sync_api import sync_playwright, expect
from audit115 import MEASURE, ROOT, TOOLS

OUT = ROOT / "output" / "questionnaire160"
OUT.mkdir(exist_ok=True, parents=True)

def exercise(browser, portable):
    tag="portable" if portable else "desktop"
    page=browser.new_page(viewport={"width":1366,"height":812},has_touch=True)
    player=browser.new_page(viewport={"width":320,"height":812},has_touch=True,offline=True)
    errors=[]

    def serve(route):
        url=urlsplit(route.request.url)
        if not portable and route.request.frame.page==page and url.netloc=="localhost":
            path=(ROOT / "dist" / url.path.lstrip("/")).resolve()
            assert ROOT / "dist" in path.parents
            route.fulfill(path=path)
        elif url.scheme in ("file","data","blob"):
            route.continue_()
        else:
            errors.append(route.request.url)
            route.abort()

    def button(name,target=page):
        return target.get_by_role("button",name=name,exact=True)

    def field(name):
        return page.get_by_label(name,exact=True)

    def download(name,target=page):
        with target.expect_download() as job:
            button(name,target).click()
        return job.value.path().read_bytes()

    def export():
        return json.loads(download("导出 JSON"))

    def check(name,target=page):
        for w in (601,600,360,320,1366):
            target.set_viewport_size(dict(width=w,height=812))
            target.evaluate("new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)))")
            if w in (320,1366):
                target.screenshot(path=OUT / f"{tag}-{name}-{w}.png")
            query=MEASURE
            if target==page:
                query=query.replace("querySelectorAll(q)","querySelectorAll('.questionnaire :is('+q+')')").replace("'html','.docTabs','.workspace','main'","'.questionnaire','.qScroll'")
            result=target.evaluate(query,44 if w<=900 else 24)
            for k in ("clipped","blocked","overflow","small"):
                assert not result[k],(w,k,result[k][:6])

    for p in (page,player):
        p.set_default_timeout(35000)
        p.on("pageerror",lambda e:errors.append(str(e)))
        p.route("**/*",serve)
    try:
        page.context.set_offline(portable)
        page.goto((ROOT / "portable/index.html").as_uri() if portable else "http://localhost/index.html")
        page.locator(".intro input[type=file]").set_input_files(ROOT / "docs/examples/lightkeeper.json")
        page.locator(".seq").wait_for()
        button("切换组件").click()
        page.locator("dialog[open] .directory").get_by_text("试玩记录",exact=True).first.click()
        page.locator(dict(TOOLS)["试玩记录"]).first.wait_for()
        button("离线问卷").click()
        expect(page.locator(".questionnaire")).to_contain_text("先给反馈一个场次")
        button("回到试玩记录").click()
        field("试玩目标").fill("隐藏的灯塔争议")
        button("开始计时").click()
        button("离线问卷").click()
        field("问卷标题").fill("这轮风暴中，你有没有机会选择自己的行动，改变两位守灯人的命运？")
        field("评分题").fill("我有机会决定引航路线。")
        field("文字题 1").fill("你在哪一步遇到了困难？")
        field("文字题 2").fill("遇见 </textarea><script>alert(1)</script> 吗？")
        button("＋ 添加文字题").click()
        expect(button("导出问卷 HTML")).to_be_disabled()
        button("移除文字题 3").click()
        check("publish")
        html=download("导出问卷 HTML")
        assert "隐藏的灯塔争议" not in html.decode() and "守灯人 · 风暴夜" not in html.decode()
        htmlpath=OUT / (tag+"-player.html")
        htmlpath.write_bytes(html)
        button("关闭问卷").click()
        button("结束并存档").click()
        original=export()
        assert len(original["forms"])==1
        form=original["forms"][0]
        assert form["sessionId"].encode() not in html and original["id"].encode() not in html
        player.goto(htmlpath.as_uri())
        button("保存回答",player).tap()
        expect(player.get_by_role("status")).to_contain_text("请先")
        player.get_by_role("radio",name="2",exact=True).tap()
        first=player.locator("form textarea").first
        first.fill("灯油剩 1 点时我不敢选内港。")
        check("reply",player)
        a=download("保存回答",player)
        assert a==download("保存回答",player)
        player.once("dialog",lambda dialog:dialog.accept())
        button("下一位",player).click()
        expect(first).to_have_value("")
        first.fill("想自己掌舵。<img src=x onerror=alert(3)>")
        player.locator("summary").click()
        b=player.get_by_label("回答文本").input_value().encode()
        assert json.loads(a)["score"]==2 and "score" not in json.loads(b)
        assert json.loads(a)["id"]!=json.loads(b)["id"]
        player.close()

        page.wait_for_function("document.querySelector('.status').innerText.includes('已自动保存')")
        page.reload()
        page.locator(".resumeDraft").first.click()
        button("离线问卷").click()
        button("回收回答").click()
        def load(*files):
            page.locator(".questionnaire input[type=file]").set_input_files([
              {"name":str(i)+".json","mimeType":"application/json","buffer":v} for i,v in enumerate(files)])
        load(a,b,a,b'{"oops":1}')
        expect(button("确认收录 2 份")).to_be_enabled()
        expect(page.locator(".questionnaire")).to_contain_text("排除重复")
        check("review")
        button("确认收录 2 份").click()
        expect(page.locator(".questionnaire")).to_have_count(0)
        after=export()
        responses=[p for p in after["plays"] if p.get("response")]
        assert len(responses)==2 and all(r["sessionId"]==form["sessionId"] for r in responses)
        assert responses[0]["response"]["answers"][0]=="灯油剩 1 点时我不敢选内港。"
        button("撤销").click()
        assert export()["plays"]==original["plays"]
        button("重做").click()
        assert export()["plays"]==after["plays"]
        button("离线问卷").click()
        button("回收回答").click()
        load(a)
        expect(page.locator(".questionnaire")).to_contain_text("已排除重复")
        expect(button("确认收录 0 份")).to_be_disabled()
        assert not errors,errors
        print(tag,"anonymous questionnaire, input isolation, offline replies, duplicates, archive, import, undo/redo OK",flush=True)
    except Exception:
        page.screenshot(path=OUT / (tag+"-failure.png"))
        if not player.is_closed():player.screenshot(path=OUT / (tag+"-player-failure.png"))
        print(errors,flush=True)
        raise
    finally:
        if not player.is_closed():player.close()
        page.close()

if __name__=="__main__":
    with sync_playwright() as pw:
        browser=pw.chromium.launch(channel="msedge",headless=True)
        for portable in (False,True):
            exercise(browser,portable)
        browser.close()
