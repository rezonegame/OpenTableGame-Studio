from playwright.sync_api import sync_playwright
from pathlib import Path
import os
os.chdir(Path(__file__).resolve().parents[1])
import fitz
w=sync_playwright().start()
b=w.chromium.launch(channel="msedge",headless=True)
p=b.new_page(viewport=dict(width=1180,height=740),offline=True)
p.set_default_timeout(12000)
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
p.locator(".sample").click()
def nav(i):p.locator('nav button').nth(i+1).click()
def pdf(btn,name):
    with p.expect_download(timeout=25000) as job:hit(btn)
    job.value.save_as(out/name)
    if p.locator(".notice button").count():p.locator(".notice button").click()
hit("设计助手")
p.get_by_label("建议草稿").fill("起始金币减一，再测一次。")
assert p.get_by_role("button",name="批准写入").is_disabled()
p.get_by_label("批准方式").select_option(label="追加规则")
hit("批准写入")
nav(2)
assert "起始金币减一" in p.get_by_label("规则正文").input_value()
nav(3)
p.locator("summary").filter(has_text="本地计算工具").click()
hit("试用行动数工具")
hit("安装工具")
p.get_by_text("14 次",exact=True).wait_for()
hit("加入试算快照")
nav(7)
hit("自由版图与配件")
for k in ("折叠立绘","转盘","骰面贴纸","玩家屏风","折叠卡盒"):
    hit("＋ "+k)
    hit("放到版图")
p.screenshot(path=out/"配件.png")
nav(4)
p.locator("summary").filter(has_text="印前检查").click()
hit("检查印件")
p.get_by_text("未发现绘制问题").wait_for(timeout=6000)
pdf("板块与版图 PDF","配件.pdf")
with fitz.open(out/"配件.pdf") as doc:
    assert len(doc)>=7
pdf("导出 JSON","配件.json")
hit("← 启动台")
p.locator("input[type=file]").first.set_input_files(out/"配件.json")
p.get_by_role("button",name="板块与版图 PDF").wait_for()
nav(1)
hit("复制当前卡牌")
assert p.locator(".playing").count()==3
hit("收放导航")
hit("收放导航")
hit("← 启动台")
p.reload()
p.locator("button.row").first.wait_for()
assert p.locator("button.row").count()==2
print("Assistant approval, five foldables, preflight and round trip OK")
assert not errors,errors
b.close()
w.stop()
