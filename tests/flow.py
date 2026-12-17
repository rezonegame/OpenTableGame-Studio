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

hit("示例 · 林场建房")
p.locator("polyline").nth(1).wait_for(state="attached")
assert p.locator('polyline').count()==2
p.screenshot(path="portable/board.png")
hit("分析资源收支 ↗")
p.get_by_text("第 2 回合",exact=True).wait_for()
hit("建房 · 需要 4 ↗")
amount=p.get_by_label("目标需求数量")
amount.fill("5")
amount.press("Tab")
hit("分析资源收支 ↗")
p.get_by_text("第 3 回合",exact=True).wait_for()
hit("在画板编辑机制")
hit("快速原型")
hit("全选便签")
with p.expect_download(timeout=15000) as job:
    hit("仅导出 PDF")
job.value.save_as("portable/forest.pdf")
with fitz.open("portable/forest.pdf") as pdf:
    assert len(pdf)==1 and len(pdf[0].get_image_info())==3
p.locator(".notice button").click()
hit("快速原型")
hit("全选便签")
hit("生成可编辑卡牌")
assert p.locator(".playing").count()==3
hit("定位来源 · 林场")
assert p.get_by_label("每轮产出数量").input_value()=="2"
with p.expect_download() as job:
    hit("导出 JSON")
job.value.save_as("portable/forest.json")
import json
d=json.loads(Path("portable/forest.json").read_text(encoding="utf8"))
assert not d["made"] and len(d["items"])==6
print("Offline analysis, navigation, PDF and editable prototypes passed")
b.close()
