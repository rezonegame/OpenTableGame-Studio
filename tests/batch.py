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

import json
p.set_default_timeout(8000)
p.on('dialog',lambda d:d.accept("图标") if d.type=="prompt" else d.accept())
def batch():
    p.locator(".tiles button").nth(8).click()
    p.get_by_text("个人资料库",exact=True).wait_for()
def export(btn,name):
    with p.expect_download() as job:hit(btn)
    job.value.save_as("portable/"+name)
def load_csv(data):
    p.locator("input[accept*='csv']").set_input_files(dict(name="list.csv",mimeType="text/csv",buffer=data.encode("utf-8-sig")))
batch()
load_csv("类型,名称,内容,数量,价格\n卡牌,商人,支付 {价格} 金币,2,3\n卡牌,船长,航行,1,\n六角板块,港口,交付,1,")
hit("确认导入")
assert p.locator("tbody tr").count()==3
export("导出选中 CSV","batch.csv")
p.locator("tbody button").first.click()
p.locator("dialog[open] input[type=file]").set_input_files("src-tauri/icons/128x128.png")
p.get_by_text("已嵌入",exact=False).wait_for()
p.get_by_label("另存为模板").fill("航海")
hit("应用排版")
hit("关联模板")
hit("＋ 收藏模板 · 航海")
p.get_by_text("模板 · 航海",exact=True).wait_for()
hit("收藏图片 1")
p.get_by_text("图片 · 图标",exact=True).wait_for()
for i in [1,0]:
    p.locator("tbody tr").nth(i).get_by_role("button",name="排版",exact=True).click()
    hit("＋ 矩形")
    if i==0:hit("＋ 椭圆")
    hit("应用排版")
hit("清空选择")
p.get_by_label("选择第 1 行").check()
hit("用选中排版更新模板")
assert p.get_by_role("button",name="局部 · 恢复").count()==1
export("导出 JSON","batch.json")
p.locator(".notice button").click()
d=json.loads(Path("portable/batch.json").read_text(encoding="utf8"))
assert [len(t["layout"]["layers"]) for t in [d["items"][0],d["items"][1],d["atlas"]["tiles"][0]]]==[6,5,6]
hit("局部 · 恢复")
p.screenshot(path="portable/batch.png")
p.set_viewport_size(dict(width=800,height=620))
assert p.locator("tbody textarea").first.bounding_box()["width"]>120
p.set_viewport_size(dict(width=1180,height=740))
hit("← 启动台")
p.reload()
batch()
p.get_by_role("button",name="复制到文档").first.click()
p.get_by_role("button",name="复制到文档").last.click()
load_csv("名称,数量\n坏行,0")
p.get_by_text("第 2 行",exact=False).wait_for()
assert p.locator("tbody tr").count()==0
hit("＋ 新增行")
hit("全选结果")
hit("关联模板")
export("导出 JSON","reused.json")
d=json.loads(Path("portable/reused.json").read_text(encoding="utf8"))
assert len(d["media"])==1 and d["items"][-1]["layout"]["layers"][-1]["text"] in d["media"]
print("CSV generation, linked edits, overrides, personal library and image reuse passed")
b.close()
