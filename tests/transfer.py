"""Offline conversion and selective CSV preview, including the last page."""
from pathlib import Path
from playwright.sync_api import sync_playwright,expect
import json,sys
root=Path(__file__).resolve().parents[1]
html=Path(sys.argv[1]) if len(sys.argv)>1 else root/"portable/index.html"
with sync_playwright() as pw:
    b=pw.chromium.launch(channel="msedge",headless=True)
    for width in [390,1280]:
        mobile=width<500
        p=b.new_page(offline=True,has_touch=mobile,is_mobile=mobile,viewport=dict(width=width,height=844))
        p.set_default_timeout(12000)
        errors=[]
        p.on("pageerror",lambda e:errors.append(str(e)))
        p.goto(html.resolve().as_uri())
        def hit(t):
            btn=p.get_by_role("button",name=t,exact=True)
            btn.tap() if mobile else btn.click()
        def export():
            with p.expect_download() as dl:hit("导出 JSON")
            result=json.loads(dl.value.path().read_bytes())
            p.locator(".notice button").first.click()
            return result
        def csv(s):
            p.locator("input[accept*='csv']").first.set_input_files(dict(name="list.csv",mimeType="text/csv",buffer=s.encode("utf-8-sig")))
        p.locator(".tiles button").nth(0).click()
        hit("转化与预览")
        d=p.locator("dialog.transfer[open]")
        expect(d.get_by_role("button",name="新增卡牌")).to_have_attribute("aria-pressed","true")
        hit("取消")
        assert len(export()["items"])==1
        hit("转化与预览")
        d.get_by_label("成果名称").fill("货运")
        d.get_by_label("写入内容").fill("交 1 货，得 1 声望")
        d.get_by_label("基础数量").fill("6")
        hit("确认写入")
        p.locator(".galleryPage").wait_for()
        doc=export()
        assert len(doc["items"])==2 and doc["items"][1]["n"]==6
        assert doc["items"][1]["sourceId"]==doc["items"][0]["id"]
        hit("转化与预览")
        hit("确认写入")
        expect(p.get_by_label("规则正文",exact=True)).to_have_value("交 1 货，得 1 声望")
        hit("撤销")
        assert not export()["rules"]
        hit("OpenTableGame Studio")
        p.locator(".tiles button").nth(8).click()
        csv("名称,数量\n"+"\n".join(f"牌{i},1" for i in range(45)))
        hit("取消全选")
        hit("下一组")
        hit("下一组")
        p.get_by_label("导入第 46 行",exact=True).check()
        hit("确认导入")
        doc=export()
        assert len(doc["items"])==1 and doc["items"][0]["title"]=="牌44"
        csv("ID,名称,数量\n"+doc["items"][0]["id"]+",更新牌,3")
        expect(p.locator(".diffRow")).to_contain_text("数量 · 1 → 3")
        hit("取消")
        assert export()["items"][0]["n"]==1
        assert p.evaluate("document.body.scrollWidth")<=width and not errors,errors
        print(width,"PASS offline transfer, undo, selective CSV, cancel",flush=True)
        p.close()
    b.close()