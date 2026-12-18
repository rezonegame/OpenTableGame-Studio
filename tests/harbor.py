from playwright.sync_api import sync_playwright
from pathlib import Path
import os
os.chdir(Path(__file__).resolve().parents[1])
import fitz
w=sync_playwright().start()
b=w.chromium.launch(channel="msedge",headless=True)
p=b.new_page(viewport=dict(width=1180,height=740),offline=True)
p.set_default_timeout(25000)
p.on('pageerror',lambda e:print('ERROR',e))
p.goto(Path('portable/index.html').resolve().as_uri())
p.wait_for_selector('button')
def hit(t):p.get_by_role("button",name=t,exact=True).click()
def snap():print(p.locator('body').aria_snapshot()[:900])

errors=[]
p.on("pageerror",lambda e:errors.append(str(e)))
p.on("dialog",lambda d:d.accept())
out=Path("output/0.2.0")
out.mkdir(parents=True,exist_ok=True)
p.locator('input[type=file]').first.set_input_files('examples/harbor-studio.json')
def nav(i):p.locator('nav button').nth(i+1).click()
def pdf(btn,name):
    with p.expect_download(timeout=25000) as job:hit(btn)
    job.value.save_as(out/name)
    if p.locator(".notice button").count():p.locator(".notice button").click()

pdf("导出开局图","雾港开局.png")
p.screenshot(path=out/"雾港.png")
nav(2)
pdf("规则 PDF","雾港规则.pdf")
pdf("导出 Markdown","雾港规则.md")
with fitz.open(out/"雾港规则.pdf") as doc:assert len(doc)>=2
nav(4)
p.locator("summary").filter(has_text="印前检查").click()
hit("检查印件")
p.get_by_text("未发现绘制问题").wait_for()
pdf("全部 PDF · 仅卡牌","雾港卡牌.pdf")
pdf("全部标记 PDF","雾港标记.pdf")
pdf("板块与版图 PDF","雾港面板.pdf")
for name in ["雾港卡牌.pdf","雾港标记.pdf","雾港面板.pdf"]:
    with fitz.open(out/name) as doc:print(name,len(doc),sum(len(pg.get_image_info()) for pg in doc))
assert not errors,errors
b.close()
w.stop()
