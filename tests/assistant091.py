"""0.9.1 release acceptance. No network leaves the browser."""
from pathlib import Path
from playwright.sync_api import sync_playwright,expect
import json,sys
root=Path(__file__).resolve().parents[1]
html=Path(sys.argv[1]) if len(sys.argv)>1 else root/"portable/index.html"
out=root/"output/playwright/ai-091"
out.mkdir(parents=True,exist_ok=True)
with sync_playwright() as pw:
    browser=pw.chromium.launch(channel="msedge",headless=True)
    for width in (390,1280):
        mobile=width<600
        p=browser.new_page(viewport={"width":width,"height":844},is_mobile=mobile,has_touch=mobile)
        p.set_default_timeout(5500)
        calls,errors=[],[]
        def route(r):
            req=r.request
            if req.url.startswith('file:'):return r.continue_()
            calls.append(req)
            assert req.url.startswith('https://example.invalid/')
            r.fulfill(json={"data":[{"id":"available"}]} if req.method=='GET' else {"choices":[{"message":{"content":"建议增加普通交货"}}]},headers={"Access-Control-Allow-Origin":"*"})
        p.route("**/*",route)
        p.on("pageerror",lambda e:errors.append(str(e)))
        p.on("dialog",lambda d:d.accept())
        def click(t):
            btn=p.get_by_role('button',name=t,exact=True)
            btn.tap() if mobile else btn.click()
        def snap(name):
            p.screenshot(path=str(out/f"{name}-{width}.png"))
            assert p.evaluate("document.body.scrollWidth")<=width
        def enter():
            if mobile:click("更多")
            click("设计助手")
        p.goto(html.resolve().as_uri())
        d=p.locator("dialog.assistant[open]")
        try:
            p.locator(".tiles button").first.click()
            assert not p.locator(".assistHint").count()
            assert "设计助手" not in p.locator("body").inner_text()
            assert not calls
            click("OpenTableGame Studio")
            click("设置")
            expect(d.locator(".providers button")).to_have_count(8)
            snap("settings")
            click("自定义")
            d.locator('[type=url]').fill("https://example.invalid/v1/chat/completions")
            d.locator('[type=password]').fill("secret-dummy")
            assert not calls
            click("刷新可用模型")
            d.get_by_label("可用模型").select_option("available")
            click("测试文字回复")
            expect(d).to_contain_text("文字测试通过")
            click("主动辅助")
            click("保存并开启")
            assert 'secret-dummy' not in p.evaluate("JSON.stringify(localStorage)")
            p.locator(".tiles button").first.click()
            p.locator(".assistHint").click()
            expect(d).to_contain_text("画板")
            question=d.get_by_label("设计问题")
            question.fill("交付怎么办")
            click("确认发送")
            expect(d.locator("article")).to_have_count(1)
            click("关闭")
            enter()
            question.fill("继续方案甲")
            click("确认发送")
            expect(d.locator("article")).to_have_count(2)
            msgs=calls[-1].post_data_json["messages"]
            assert [m["role"] for m in msgs]==["system","user","assistant","user"]
            assert "交付怎么办" in msgs[1]['content']
            assert calls[-1].headers["authorization"]=="Bearer secret-dummy"
            snap("conversation")
            d.get_by_label("批准方式").select_option(label="待验证问题")
            click("预览修改")
            click("确认写入")
            expect(p.locator(".memo")).to_have_count(2)
            click("撤销")
            expect(p.locator(".memo")).to_have_count(1)
            click("OpenTableGame Studio")
            p.locator(".tiles button").nth(1).click()
            enter()
            expect(d.locator("article")).to_have_count(0)
            d.get_by_role("button",name="设置",exact=True).click()
            click("静默辅助")
            click("保存设置")
            click("关闭")
            assert not p.locator(".assistHint").count()
            enter()
            d.get_by_role("button",name="设置",exact=True).click()
            d.get_by_role("switch",name="关闭 AI 辅助").click()
            assert not p.locator(".assistHint").count()
            assert not p.get_by_role("button",name="设计助手").count()
            p.reload()
            click("设置")
            expect(d.locator('[type=password]')).to_have_value("")
            expect(d.get_by_label("模型",exact=True)).to_have_value("available")
            assert not errors and len(calls)==4,errors
            print(width,"PASS settings, off, context, request, follow-up, approval, undo, isolation", flush=True)
        except Exception:
            print(errors,p.locator("dialog[open]").all_inner_texts().__str__()[:360],flush=True)
            p.screenshot(path=str(out/"issue.png"))
            raise
        p.close()
    browser.close()