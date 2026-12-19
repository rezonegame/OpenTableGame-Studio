"""Hands-on learning journeys in a real offline single-file build."""
from pathlib import Path
from playwright.sync_api import sync_playwright, expect
import sys
root = Path(__file__).resolve().parents[1]
out = root/"output/0.9.8"
out.mkdir(parents=True,exist_ok=True)
html=Path(sys.argv[1]) if len(sys.argv)>1 else root/"portable/index.html"
with sync_playwright() as pw:
    browser=pw.chromium.launch(channel="msedge",headless=True)
    for width,height in [(1280,800),(360,720)]:
        mobile=width<900
        page=browser.new_page(offline=True,has_touch=mobile,is_mobile=mobile,viewport=dict(width=width,height=height))
        page.set_default_timeout(8500)
        errors=[]
        page.on('pageerror',lambda e:errors.append(str(e)))
        def hit(t):
            locator=page.get_by_role("button",name=t,exact=True)
            locator.tap() if mobile else locator.click()
        def snap(s):
            page.screenshot(path=str(out/f"{s}{width}.png"))
            assert page.evaluate("document.body.scrollWidth")<=width
        def action():
            page.locator(".coach button").first.click()
        page.goto(html.resolve().as_uri())
        page.locator(".firstSteps").wait_for()
        snap("home")
        try:
            page.locator(".helpLaunch").click()
            page.get_by_label("搜索操作和术语").fill("随机种子")
            page.get_by_text("随机过程的起始编号",exact=False).wait_for()
            hit("关闭")
            page.locator(".firstSteps button").nth(0).click()
            page.locator(".memo b").first.wait_for()
            hit("OpenTableGame Studio")
            page.reload()
            page.locator(".resumeDraft").click()
            expect(page.locator(".coach")).to_contain_text("写想法")
            page.locator(".memo b").first.click()
            page.get_by_label("便签标题").fill("伐木")
            page.get_by_label("便签正文").fill("获得 2 木材")
            snap("note")
            action()
            expect(page.locator(".coach")).to_contain_text("制作数量")
            action()
            copies = page.locator("[data-guide=copies]")
            copies.focus()
            copies.fill("3")
            # Leave the uncommitted edit focused across a workbench re-render.
            page.set_viewport_size(dict(width=width+16,height=height))
            page.wait_for_timeout(850)
            expect(copies).to_have_value("3")
            page.set_viewport_size(dict(width=width,height=height))
            page.locator("[data-guide=copies]").blur()
            if mobile: hit("完成")
            action()
            expect(page.locator(".coach")).to_contain_text("全部 PDF · 仅卡牌")
            action()
            with page.expect_download() as pdf: hit("全部 PDF · 仅卡牌")
            assert pdf.value.suggested_filename.endswith(".pdf")
            expect(page.locator(".coach")).to_contain_text("完成练习")
            action()
            hit("OpenTableGame Studio")
            print(width,"PDF lesson passed",flush=True)
            page.locator(".firstSteps button").nth(1).click()
            action()
            page.locator(".seq").wait_for()
            action()
            hit("开始推演")
            page.locator("[data-guide=move]").first.click()
            expect(page.locator(".coach")).to_contain_text("去写试玩笔记")
            action()
            page.get_by_label("试玩笔记").fill("入夜消耗灯油")
            hit("记录本轮")
            expect(page.locator(".coach")).to_contain_text("完成练习")
            action()
            hit("OpenTableGame Studio")
            print(width,"Manual replay lesson passed",flush=True)
            page.locator(".firstSteps button").nth(2).click()
            action()
            hit("对照试算 · 2 个方案")
            page.get_by_role("button",name="存入试玩记录").wait_for()
            snap("compare")
            with page.expect_download() as md: hit("导出对照报告")
            report=md.value.path().read_text(encoding="utf8")
            assert "双人值守" in report and "四人换班" in report
            hit("存入试玩记录")
            hit("查看试玩记录")
            expect(page.locator(".coach")).to_contain_text("完成练习")
            action()
            hit("操作指南")
            page.get_by_label("搜索操作和术语").fill("起手")
            snap("guide")
            hit("关闭")
            hit("隐藏随手提示")
            assert not page.locator(".coach").count()
            page.keyboard.press("F1")
            hit("显示随手提示")
            hit("关闭")
            expect(page.locator(".coach")).to_be_visible()
            assert not errors, errors
            print(width,"Profile comparison lesson passed",flush=True)
        except Exception:
            page.screenshot(path=str(out/"error.png"))
            print(errors,page.locator(".coach").all_text_contents())
            raise
        page.close()
    browser.close()
