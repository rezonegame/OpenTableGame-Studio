"""Offline first-run journeys and the geometry of actual exported A4 PDFs."""
from pathlib import Path
from playwright.sync_api import sync_playwright,expect
import fitz, json, sys, uuid
root=Path(__file__).resolve().parents[1]
out=root/"output/playwright/studio-098"
out.mkdir(parents=True,exist_ok=True)
ident="群岛试印-"+uuid.uuid4().hex[:8]
mm=72/25.4
def check(p,tag):
    errors=[]
    p.on("pageerror",lambda e:errors.append(str(e)))
    p.set_default_timeout(15000)
    def hit(text):
        el=p.get_by_role("button",name=text,exact=True).first
        if tag=="phone":el.tap()
        else:el.click()
    def label(text):return p.get_by_label(text,exact=True)
    def download(text,name):
        path=out/(tag+"-"+name)
        with p.expect_download(timeout=30000) as dl:hit(text)
        dl.value.save_as(path)
        if p.locator(".notice button").count():p.locator(".notice button").first.click()
        return path
    def proof():
        p.locator(".proofs summary").click()
        p.get_by_label("卡牌翻边方式").select_option("long")
        label("水平偏差 mm").fill("4")
        expect(p.get_by_role("button",name="应用背面修正")).to_be_disabled()
        label("水平偏差 mm").fill("1.5")
        label("垂直偏差 mm").fill("-1")
        hit("应用背面修正")
        expect(p.locator(".proofs")).to_contain_text("已按水平 1.5")
        p.screenshot(path=out/(tag+"-proof.png"))
    hit("设计资源库")
    lib=p.locator("dialog.resources")
    expect(lib).to_contain_text("找到 50 条")
    hit("纸样")
    expect(lib.locator(".results button").filter(has_text="打印尺寸校准")).to_have_count(1)
    lib.locator(".results button").filter(has_text="双面套准检查").click()
    hit("加入本次清单")
    lib.locator(".results button").filter(has_text="跨页版图装配").click()
    hit("加入本次清单")
    lib.locator(".bundle summary").click()
    expect(lib.locator(".bundle")).to_contain_text("2 项")
    assert lib.evaluate("e=>e.scrollWidth<=e.clientWidth+1")
    p.screenshot(path=out/(tag+"-library.png"))
    if tag=="win":
        hit("关闭资料库")
        d=json.loads((root/"examples/frost-rail.json").read_bytes())
        d.update(title=ident,tool=4)
        p.locator(".intro input[type=file]").set_input_files(dict(name="proof.json",mimeType="application/json",buffer=json.dumps(d).encode()))
        proof()
        expect(p.locator(".status").first).to_contain_text("已自动保存")
        assert not errors,errors
        print("PASS Windows resources, pair selection, press controls and save")
        return
    data=download("导出清单 Markdown","list.md").read_text(encoding="utf8")
    assert data.count("- [ ]")==6 and "core/duplex" in data and "core/seams" in data
    hit("新建检查文档")
    expect(label("规则正文")).to_have_value(data)
    hit("OpenTableGame Studio")
    p.locator(".firstSteps button").nth(3).click()
    expect(p.locator(".coach")).to_contain_text("放置港口")
    hit("格位 1")
    expect(p.locator(".coach")).to_contain_text("铺满海面")
    hit("海面")
    hit("填充空格")
    hit("去制作清单 →")
    p.locator(".paperPlan summary").first.click()
    expect(p.locator(".paperPlan")).to_contain_text("R1 C2")
    p.screenshot(path=out/(tag+"-map.png"))
    proof()
    with fitz.open(download("单件试印 PDF","part.pdf")) as pdf:
        assert len(pdf)==1 and abs(fitz.Rect(pdf[0].get_image_info()[0]["bbox"]).width/mm-40)<.01
    label("补打页码").fill("3")
    expect(p.get_by_role("button",name="导出所选版图页 PDF")).to_be_disabled()
    label("补打页码").fill("2,2")
    with fitz.open(download("导出所选版图页 PDF","page.pdf")) as pdf:
        assert len(pdf)==1 and "R1 C2" in pdf[0].get_text()
        subset=pdf[0].get_pixmap().samples
    with fitz.open(download("板块与版图 PDF","board.pdf")) as pdf:
        assert len(pdf)==2 and pdf[1].get_pixmap().samples==subset
        assert "R1 C1" in pdf[0].get_text()
    expect(p.locator(".coach")).to_contain_text("完成练习")
    doc=json.loads(download("导出 JSON","map.json").read_text(encoding="utf8"))
    assert len(doc["runs"])==1 and doc["runs"][0]["kind"]=="tileMade"
    hit("OpenTableGame Studio")
    d=json.loads((root/"examples/frost-rail.json").read_bytes())
    d.update(title=ident,tool=4)
    p.locator(".intro input[type=file]").set_input_files(dict(name="proof.json",mimeType="application/json",buffer=json.dumps(d).encode()))
    proof()
    for side in ["long","short"]:
        p.get_by_label("卡牌翻边方式").select_option(side)
        if side=="short":
            label("水平偏差 mm").fill("1.5")
            label("垂直偏差 mm").fill("-1")
            hit("应用背面修正")
        with fitz.open(download("导出校准页 PDF",side+".pdf")) as pdf:
            assert len(pdf)==2
            assert any(abs(e["rect"].width/mm-100)<.01 and abs(e["rect"].height/mm-100)<.01 for e in pdf[0].get_drawings())
            rings=[e for e in pdf[1].get_drawings() if abs(e['rect'].width/mm-4)<.01]
            assert len(rings)==4
            r=rings[0]["rect"]
            cx=(r.x0+r.x1)/2/mm;cy=(r.y0+r.y1)/2/mm
            assert abs(cx-(179.5 if side=="long" else 30.5))<.01 and abs(cy-(43 if side=="long" else 254))<.01
        with fitz.open(download("试印首张卡纸 PDF",side+"-cards.pdf")) as pdf:
            assert len(pdf)==2
            front=pdf[0].get_image_info();back=pdf[1].get_image_info()
            assert len(front)==len(back)>0
            for a,b in zip(front,back):
                x,y,w,h=[v/mm for v in a["bbox"]]
                u,v=[n/mm for n in b["bbox"][:2]]
                assert abs(u-(210-w+1.5 if side=="long" else x-1.5))<.01
                assert abs(v-(y+1 if side=="long" else 297-h-1))<.01
    hit("清除修正")
    p.get_by_label("卡牌翻边方式").select_option("long")
    download("导出校准页 PDF","clean-long.pdf")
    p.get_by_label("卡牌翻边方式").select_option("short")
    download("导出校准页 PDF","clean.pdf")
    doc=json.loads(download("导出 JSON","check.json").read_text(encoding="utf8"))
    assert not doc.get("runs") and not doc["press"].get("offset")
    assert not errors,errors
    print(tag,"PASS library to checklist, guided board, reprint pixel match, part dimensions, long/short PDF geometry and no proof batches")
if __name__=="__main__":
    html=Path(sys.argv[1] if len(sys.argv)>1 else "portable/index.html").resolve()
    with sync_playwright() as pw:
        b=pw.chromium.launch(channel="msedge",headless=True)
        for tag,width in [("desktop",1280),("phone",390)]:
            p=b.new_page(offline=True,viewport=dict(width=width,height=844),has_touch=width<500,is_mobile=width<500)
            p.goto(html.as_uri())
            try:check(p,tag)
            except Exception:
                p.screenshot(path=out/(tag+"-issue.png"))
                raise
            p.close()
        b.close()