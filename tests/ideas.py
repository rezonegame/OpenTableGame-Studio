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

p.set_default_timeout(9000)
import json
p.locator(".tiles button").nth(9).click()
hit("机制资料库")
p.get_by_role("searchbox").fill("拍卖")
hit("用作构思模板")
p.get_by_label("步骤 3").fill("是否有人连续两轮没有金币？")
hit("保存方法副本")
hit("生成画板便签")
notes=p.locator(".memo")
notes.nth(2).wait_for()
assert notes.count()==3
notes.nth(1).click(modifiers=["Shift"])
p.get_by_text("已选 2",exact=True).wait_for()
before=[q.bounding_box() for q in notes.all()]
p.mouse.move(before[1]["x"]+55,before[1]["y"]+40)
p.mouse.down()
p.mouse.move(before[1]["x"]+75,before[1]["y"]+70,steps=6)
p.mouse.up()
after=[q.bounding_box() for q in notes.all()]
for i in range(3):
    assert abs(after[i]["x"]-before[i]["x"]-(20 if i<2 else 0))<1
p.once("dialog",lambda d:d.accept("讨论"))
hit("移入图层")
hit("快速原型")
assert p.locator("dialog[open] input:checked").count()==2
hit("取消")
hit("横排")
assert abs(notes.nth(0).bounding_box()["y"]-notes.nth(1).bounding_box()["y"])<1
hit("取消多选")
notes.nth(2).click()
hit("记录关联试玩")
p.locator("main textarea").fill("模拟反馈：两位玩家第二轮无力竞标。")
hit("记录本轮")
hit("定位问题 · 试玩问题 ↗")
p.get_by_label("试玩状态").select_option("需调整")
with p.expect_download() as job:hit("导出 JSON")
job.value.save_as("portable/ideas.json")
p.locator(".notice button").click()
doc=json.loads(Path("portable/ideas.json").read_text(encoding="utf8"))
assert len(doc["methods"])==1 and len(doc["links"])==2
assert all(q["layer"]=="讨论" for q in doc["items"][:2])
assert doc["plays"][0]["issueId"]==doc["items"][2]["id"]
hit("← 启动台")
p.locator("input[type=file]").set_input_files("portable/ideas.json")
p.locator("nav button").nth(6).click()
hit("定位问题 · 试玩问题 ↗")
assert p.get_by_label("试玩状态").input_value()=="需调整"
hit("← 启动台")
hit("示例 · 河谷造桥")
p.locator("nav button").nth(4).click()
def rounds(n):
    el=p.get_by_label("回合数",exact=True)
    el.fill(str(n));el.press("Tab")
rounds(8)
hit("运行模拟")
assert p.locator(".step").count()==9
p.locator(".trace").scroll_into_view_if_needed()
p.screenshot(path="portable/rounds.png")
rounds(5)
assert p.locator(".trace").count()==0
hit("运行模拟")
hit("将结果保存为试玩问题")
hit("记录关联试玩")
assert "资源循环" in p.locator(".issuePick option:checked").inner_text()
b.close()
print("Brainstorm, group drag, feedback roundtrip, simulation and invalidation passed")
