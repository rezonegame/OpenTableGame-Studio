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

p.locator(".tiles button").nth(7).click()
hit("＋ 新建板块")
p.locator("summary").filter(has_text="网格设置").click()
p.get_by_label("列数",exact=True).fill("6")
p.get_by_label("行数",exact=True).fill("3")
hit("应用网格")
hit("填充空格")
hit("自由版图与配件")
for k in ["自由地形","异形配件","玩家面板"]:
    hit("＋ "+k)
    hit("放到版图")
p.get_by_label("X",exact=True).fill("90")
p.get_by_label("X",exact=True).blur()
assert p.locator(".board button").count()==3
hit("查看制作清单 ↗")
with p.expect_download(timeout=20000) as task:hit("板块与版图 PDF")
task.value.save_as("portable/terrain.pdf")
with fitz.open("portable/terrain.pdf") as pdf:
    print([len(pg.get_image_info()) for pg in pdf])
    assert len(pdf)==7
    assert all(len(pg.get_image_info())==12 for pg in [pdf[3],pdf[4]])
    left=pdf[3].get_image_info()[2]["bbox"][0]
    right=pdf[4].get_image_info()[0]["bbox"][0]
    assert abs((left-right)*25.4/72-117)<0.01
    # A blank area inside the trimmed board must remain white after rasterization.
    for page in (pdf[-2],pdf[-1]):
        pix=page.get_pixmap()
        assert pix.pixel(pix.width//2, pix.height-155)==(255,255,255)
    assert len(pdf[-1].get_image_info())==1
b.close()
