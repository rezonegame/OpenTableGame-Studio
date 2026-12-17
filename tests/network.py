from playwright.sync_api import sync_playwright
from pathlib import Path
import os
os.chdir(Path(__file__).resolve().parents[1])
w=sync_playwright().start()
b=w.chromium.launch(channel="msedge",headless=True)
p=b.new_page(viewport=dict(width=1180,height=740),offline=True)
p.set_default_timeout(8000)
errors=[]
p.on('pageerror',lambda e:errors.append(e))
p.goto(Path('portable/index.html').resolve().as_uri())
p.wait_for_selector('button')
def hit(t):p.get_by_role("button",name=t,exact=True).click()
import json
out=Path("output/0.1.12")
out.mkdir(exist_ok=True,parents=True)
def change(name,n):
 el=p.get_by_label(name,exact=True)
 el.fill(str(n))
 el.press("Tab")
def export(file):
 with p.expect_download() as j:hit("导出 JSON")
 j.value.save_as(out/file)
 p.locator(".notice button").click()
 return json.loads((out/file).read_text(encoding='utf8'))
hit("示例 · 陶器工坊")
board=p.locator('.plane')
board.wait_for()
p.screenshot(path=str(out/"画板.png"))
hit("手绘")
hit("砖红笔")
area=board.bounding_box()
x=area['x']+area["width"]-100
y=area['y']+140
p.mouse.move(x,y)
p.mouse.down()
p.mouse.move(x+34,y+28,steps=12)
p.mouse.move(x,y+60,steps=12)
p.mouse.up()
ink=p.locator("svg.ink polyline[points*=',']")
ink.first.wait_for(state="attached")
assert ink.count()==1
hit("隐藏笔迹")
assert ink.count()==0
hit("显示笔迹")
assert ink.count()==1
hit("整笔擦除")
p.mouse.click(x+34,y+28)
assert ink.count()==0
hit("平移")
p.mouse.move(x,y)
p.mouse.wheel(0,-100)
p.wait_for_timeout(250)
hit("松绿笔")
p.mouse.move(x,y)
p.mouse.down()
p.mouse.move(x+36,y+50,steps=8)
p.mouse.up()
hit("结束手绘")
assert ink.count()==1
doc=export("手绘.json")
assert len(doc['ink'][0]['points'])>5
hit("调试转移 开窑")
assert p.get_by_label("触发门槛").input_value()=="3"
lab=p.locator(".debugger")
p.locator(".route").first.click()
for i in range(4):hit("下一回合")
assert "已达标" in lab.inner_text()
result=lab.inner_text()
hit("上一步")
assert "还差 3" in lab.inner_text()
hit("下一回合")
assert lab.inner_text()==result
p.screenshot(path=str(out/"调试.png"))
p.locator('.route').first.click()
change("成功率 %",0)
assert "第 0 回合" in lab.inner_text()
hit("推进 5 轮")
assert "备用产出" in lab.inner_text()
hit("反转方向")
assert "陶器 → 陶土" in lab.inner_text()
hit("恢复普通连线")
hit("启用转移 · 陶土 → 陶器")
change("连线名称","烧制")
change("支付数量",2)
hit("提前结算")
assert "烧制" in p.locator(".route").first.inner_text()
hit("下一回合")
hit("保存本轮为试玩问题")
hit("记录关联试玩")
assert "第 1 回合" in p.locator(".issuePick option:checked").inner_text()
p.locator('nav button').nth(1).click()
data=export("验证.json")
assert len(data['routes'])==2 and len(data["ink"])==1
hit("← 启动台")
p.locator('input[type=file]').set_input_files(out/"验证.json")
p.locator("svg.ink polyline[points]").wait_for(state="attached")
hit("调试转移 烧制")
assert p.get_by_label("支付数量",exact=True).input_value()=="2"
assert not errors,errors
print("Ink, zoom, erasing, routing, replay, reset, issue and import passed")
b.close()
