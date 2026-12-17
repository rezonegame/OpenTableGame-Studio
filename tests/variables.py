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
hit("示例 · 林场建房")
p.locator(".memo").first.wait_for()
def change(label,n):
 el=p.get_by_label(label,exact=True)
 el.fill(str(n))
 el.press("Tab")
change("每轮产出数量",5)
change("产量",3)
assert p.get_by_label("每轮产出数量").input_value()=="5"
hit("恢复公式")
assert p.get_by_label("每轮产出数量").input_value()=="3"
change("数量公式","产量*2")
hit("应用公式")
assert p.get_by_label("每轮产出数量").input_value()=="6"
hit("分析资源收支 ↗")
p.get_by_label("试算变量").select_option(value="产量")
p.get_by_text("第 1 回合 → 第 2 回合",exact=True).wait_for()
assert p.get_by_label("产量",exact=True).input_value()=="3"
hit("在画板编辑机制")
note=p.locator(".memo").filter(has_text="林场").first
note.click()
change("内容","产出 {产量*2} 份木材")
assert "产出 6" in note.inner_text()
def drag(i):
 a=note.bounding_box()
 dest=p.locator("nav [data-transfer='"+str(i)+"']").bounding_box()
 p.mouse.move(a["x"]+15,a["y"]+15)
 p.mouse.down()
 p.mouse.move(dest["x"]+15,dest["y"]+15,steps=9)
 p.mouse.up()
 p.get_by_label("配件样式").wait_for()
 assert a==note.bounding_box()
drag(7)
assert p.get_by_label("配件样式").input_value()=="square"
hit("取消")
drag(1)
hit("生成可编辑卡牌")
p.locator('.playing').first.wait_for()
change("名称","正式版")
change("制作数量",4)
hit("定位来源 · 林场")
change("内容","改为 {产量*3} 份木材")
hit("快速原型")
hit("更新未改写字段")
p.locator('nav button').nth(2).click()
p.locator(".playing").filter(has_text="正式版").click()
assert p.locator('.playing').count()==1
assert "改为 9" in p.locator('.playing').inner_text()
assert p.get_by_label("制作数量",exact=True).input_value()=="4"
p.get_by_text("新增数值变量",exact=True).click()
p.get_by_placeholder("如 产量").fill("木材")
change("数值",7)
hit("添加变量")
hit("插入木材")
assert "7" in p.locator('.playing').inner_text()
hit("移除变量 木材")
p.get_by_text("还有内容或机制引用此名称，请先解除引用。").wait_for()
hit("新建或打开文档")
p.reload()
p.locator('button.row').filter(has_text="林场建房").click()
assert p.get_by_label("木材",exact=True).input_value()=="7"
assert not errors,errors
print("Binding, override, what-if, drag, cancellation, field sync passed")
b.close()
