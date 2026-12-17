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

hit("示例 · 河谷造桥")
hit("快速原型")
p.get_by_label("配件样式").select_option("hex")
hit("全选便签")
hit("生成可编辑板块")
hit("底色 2")
hit("格位 1")
hit("格位 2")
hit("木材")
hit("底色 4")
hit("格位 5")
p.screenshot(path="portable/atlas.png")
hit("查看制作清单 ↗")
def export(button,name,counts):
    with p.expect_download(timeout=20000) as task:hit(button)
    task.value.save_as("portable/"+name+".pdf")
    p.locator(".notice button").click()
    with fitz.open("portable/"+name+".pdf") as pdf:
        assert [len(page.get_image_info()) for page in pdf]==counts
        if len(pdf)>1:
            boxes=[fitz.Rect(x["bbox"]) for x in pdf[1].get_image_info()]
            assert abs((boxes[1].x0-boxes[0].x0)*25.4/72-30)<.01
            assert abs((boxes[1].y0-boxes[0].y0)*25.4/72-17.32)<.01
export("板块与版图 PDF","all",[6,3])
p.on("dialog",lambda dialog:dialog.accept())
hit("确认板块与版图制齐")
assert p.get_by_role("button",name="补打板块与版图 0 件").is_disabled()
p.locator("nav button").nth(8).click()
hit("伐木场")
hit("底色 3")
hit("查看制作清单 ↗")
export("补打板块与版图 2 件","reprint",[1,3])
hit("确认板块与版图制齐")
p.locator("nav button").nth(8).click()
hit("格位 3")
hit("查看制作清单 ↗")
export("补打板块与版图 1 件","map",[4])
hit("← 启动台")
p.reload()
p.locator("button.row").first.click()
p.get_by_role("button",name="补打板块与版图 1 件").wait_for()
print("Atlas propagation, 30 mm spacing, change detection and draft persistence passed")
b.close()
