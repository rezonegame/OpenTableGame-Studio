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
p.locator("summary").filter(has_text="区域与图层").click()
def change(name,v):
    el=p.get_by_label(name,exact=True)
    el.fill(v)
    el.press("Tab")
change("所属区域","采集")
change("所属图层","资源")
assert p.locator(".zone").inner_text()=="采集"
row=p.locator(".layers div").filter(has_text="资源")
row.get_by_text("可见").click()
assert p.locator(".memo").count()==2
assert p.locator("polyline").count()==1
row.get_by_text("输出").click()
hit("快速原型")
hit("全选便签")
assert p.locator(".choices label").count()==2
hit("取消")
row.get_by_text("不输出").click()
hit("快速原型")
p.get_by_label("输出区域").select_option("采集")
hit("全选便签")
assert p.locator(".choices label").count()==1
def export(shape,h):
    p.get_by_label("配件样式").select_option(shape)
    with p.expect_download(timeout=12000) as job:
        hit("仅导出 PDF")
    job.value.save_as("portable/"+shape+".pdf")
    with fitz.open("portable/"+shape+".pdf") as pdf:
        images=pdf[0].get_image_info()
        assert len(images)==1
        rect=fitz.Rect(images[0]["bbox"])
        assert abs(rect.width*25.4/72-40)<.01 and abs(rect.height*25.4/72-h)<.01
    p.locator(".notice button").click()
export("hex",34.641)
row.get_by_text("隐藏").click()
p.locator(".memo").filter(has_text="林场").click()
hit("快速原型")
export("square",40)
p.locator("nav button").nth(4).click()
hit("开始试算")
change("回合数","1")
change("额外数量","2")
p.get_by_text("50.00%",exact=True).wait_for()
hit("← 启动台")
p.reload()
p.locator("button.row").first.click()
p.get_by_text("50.00%",exact=True).wait_for()
print("Area, visibility, independent output, tile dimensions and chance persistence passed")
hit("← 启动台")
hit("示例 · 河谷造桥")
hit("全览")
assert p.locator('.zone').count()==2
p.screenshot(path="portable/bridge.png")
p.locator("nav button").nth(4).click()
p.get_by_text("25.00%",exact=True).wait_for()
change("回合数","2")
p.get_by_text("100.00%",exact=True).wait_for()
b.close()
