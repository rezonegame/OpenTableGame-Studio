from playwright.sync_api import sync_playwright
from pathlib import Path
import os
os.chdir(Path(__file__).resolve().parents[1])
import fitz
w=sync_playwright().start()
b=w.chromium.launch(channel="msedge",headless=True)
p=b.new_page(viewport=dict(width=1180,height=740),offline=True)
p.set_default_timeout(4500)
p.on('pageerror',lambda e:print('ERROR',e))
p.goto(Path('portable/index.html').resolve().as_uri())
p.wait_for_selector('button')
def hit(t):p.get_by_role("button",name=t,exact=True).click()
def snap():print(p.locator('body').aria_snapshot()[:900])

import json
def change(name,value):
    el=p.get_by_label(name,exact=True)
    el.fill(str(value))
    el.press("Tab")
def export(btn,path):
    with p.expect_download(timeout=16000) as job:hit(btn)
    job.value.save_as("portable/"+path)
    p.locator(".notice button").click()
p.locator(".sample").click()
p.locator("nav button").nth(2).click()
hit("视觉排版")
change("宽 mm",56)
change("高 mm",80)
hit("＋ 椭圆")
corner=p.locator('.resize').bounding_box()
x,y=corner['x']+6,corner['y']+6
p.mouse.move(x,y)
p.mouse.down()
p.mouse.move(x+20,y+20,steps=4)
p.mouse.up()
assert int(p.get_by_label("宽 %",exact=True).input_value())>60
change("宽 %",20)
change("高 %",14)
hit("水平居中")
change("上 %",80)
p.locator("dialog[open] input[type=file]").set_input_files("src-tauri/icons/128x128.png")
p.get_by_text("已嵌入",exact=False).wait_for()
change("宽 %",14)
change("高 %",10)
hit("水平居中")
change("上 %",82)
change("另存为模板","集市")
p.screenshot(path="portable/editor.png")
hit("应用排版")
p.locator(".playing canvas").wait_for()
p.locator("nav button").nth(5).click()
export("全部 PDF · 仅卡牌","mixed.pdf")
with fitz.open("portable/mixed.pdf") as pdf:
    assert len(pdf)==2
    for page,(w,h) in zip(pdf,[(56,80),(63,88)]):
        box=fitz.Rect(page.get_image_info()[0]["bbox"])
        assert abs(box.width*25.4/72-w)<.01 and abs(box.height*25.4/72-h)<.01
p.locator("nav button").nth(8).click()
hit("＋ 新建板块")
change("板块名称","商会")
change("板块说明","支付 {价格} 金币")
hit("视觉排版")
p.get_by_label("套用模板").select_option("0")
hit("应用排版")
hit("格位 1")
export("导出 JSON","layout.json")
doc=json.loads(Path("portable/layout.json").read_text(encoding="utf8"))
assert len(doc["media"])==1 and len(doc["atlas"]["tiles"][0]["layout"]["layers"])==5
hit("← 启动台")
p.reload()
p.locator("input[type=file]").set_input_files("portable/layout.json")
hit("查看制作清单 ↗")
export("板块与版图 PDF","shared.pdf")
with fitz.open("portable/shared.pdf") as pdf:
    assert len(pdf)==2
    assert abs(fitz.Rect(pdf[0].get_image_info()[0]["bbox"]).width*25.4/72-40)<.01
print("Layout, local image, template, mixed card sizes, tile and JSON passed")
b.close()
