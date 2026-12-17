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

import json, subprocess
docs=json.loads(subprocess.check_output(["node","tests/project-sample.mjs"]))
p.evaluate("ds=>{for(const d of ds)localStorage.setItem('otgs.v1:'+d.id,JSON.stringify(d))}",docs)
p.reload()
hit("项目与素材")
p.get_by_label("项目名称").fill("河谷渡口")
p.get_by_label("港口订单",exact=False).check()
hit("复制到项目 · 3 份")
p.locator("dialog .doc").first.wait_for()
assert p.locator("dialog .doc").count()==3
assert p.locator("dialog .asset").count()==2
p.locator("dialog .columns section").last.locator("select").select_option(label="渡口规则")
p.locator("dialog .asset button").first.click()
p.get_by_text("素材已复制到 渡口规则").wait_for()
p.screenshot(path="portable/projects.png")
with p.expect_download() as task:hit("导出项目包")
path=Path("portable/demo.otgs.json")
task.value.save_as(path)
data=json.loads(path.read_text(encoding="utf8"))
assert len(data["images"])==1 and len(data["docs"])==3
p.close()
p=b.new_page(viewport=dict(width=1180,height=740),offline=True)
p.set_default_timeout(6000)
p.goto(Path('portable/index.html').resolve().as_uri())
hit("项目与素材")
p.locator("dialog input[type=file]").set_input_files(path)
p.locator("dialog .doc").first.wait_for()
p.reload()
hit("项目与素材")
ds=p.evaluate("()=>Object.keys(localStorage).filter(k=>k.startsWith('otgs.v1:')).map(k=>JSON.parse(localStorage[k]))")
assert len(ds)==3 and not {d["id"] for d in ds}.intersection(d["id"] for d in data["docs"])
ds={d["title"]:d for d in ds}
assert ds["港口订单"]["items"][0]["reference"]["doc"]==ds["河谷地图"]["id"]
assert ds["河谷地图"]["items"][0]["reference"]["doc"]==ds["渡口规则"]["id"]
assert ds["渡口规则"]["assets"] and ds["渡口规则"]["media"]
p.locator("dialog .doc").filter(has_text="河谷地图").click()
hit("自由版图与配件")
assert p.locator(".board button").count()==8
hit("查看制作清单 ↗")
with p.expect_download(timeout=20000) as task:hit("板块与版图 PDF")
task.value.save_as("portable/demo.pdf")
with fitz.open("portable/demo.pdf") as pdf:assert len(pdf)==4
print("Project collection, deduplication, offline import, relink, re-open and print passed")
b.close()
