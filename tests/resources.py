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
p.on("dialog",lambda d:d.accept())
out=Path("output/0.1.13")
out.mkdir(parents=True,exist_ok=True)
hit("设计资源库")
lib=p.locator("dialog.resources")
lib.get_by_text("找到 38 条").wait_for()
p.screenshot(path=str(out/"资源库.png"))
hit("管理资料包")
file=lib.locator("input[type=file]")
file.set_input_files("examples/table-check.resources.json")
hit("确认安装")
hit("浏览资料")
lib.get_by_role("searchbox").fill("节奏 等待")
lib.get_by_text("回合空档观察",exact=True).last.wait_for()
hit("☆ 收藏")
hit("关闭资料库")
assert p.locator("button.row").count()==0
p.reload()
hit("设计资源库")
hit("只看收藏")
lib.get_by_text("找到 1 条").wait_for()
hit("用作构思模板")
assert p.get_by_label("方法名称").input_value()=="回合空档观察"
hit("机制资料库")
hit("管理资料包")
file.set_input_files("examples/table-check.resources.json")
lib.get_by_text("本机已有相同或更高版本",exact=False).wait_for()
pack=json.loads(Path("examples/table-check.resources.json").read_text(encoding="utf8"))
pack['version']=2
pack["entries"][0]["name"]="新版名称"
file.set_input_files(dict(name="pack.json",mimeType="application/json",buffer=json.dumps(pack).encode()))
hit("确认更新")
hit("停用")
hit("浏览资料")
lib.get_by_text("找到 38 条").wait_for()
hit("管理资料包")
hit("启用")
with p.expect_download() as j:lib.locator(".pack").last.get_by_text("导出资料包").click()
j.value.save_as(out/"update.json")
assert json.loads((out/"update.json").read_text(encoding="utf8"))==pack
hit("移除资料包")
hit("关闭资料库")
assert p.get_by_label("方法名称").input_value()=="回合空档观察"
assert not errors,errors
print("Independent shelf, install, update, export, star and detached copy passed")
b.close()
