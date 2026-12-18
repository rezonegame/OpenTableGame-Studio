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
import fitz,json
out=Path("output/0.1.11")
out.mkdir(exist_ok=True,parents=True)
def change(name,v):
 el=p.get_by_label(name,exact=True)
 el.fill(str(v))
 el.press("Tab")
def export(name,file):
 with p.expect_download(timeout=20000) as j:hit(name)
 j.value.save_as(out/file)
 p.locator('.notice button').click()
def nav(i):p.locator("nav button").nth(i+1).click()
p.locator(".sample").click()
nav(1)
hit("视觉排版")
p.get_by_label("成品预设").select_option("4")
assert p.get_by_label("宽 mm",exact=True).input_value()=="120"
hit("取消")
hit("共用牌背")
hit("＋ 多边形")
hit("增加顶点")
assert p.locator(".vertex").count()==6
hit("毫米")
change("宽 · mm",12.5)
change("高 · mm",12.5)
hit("水平居中")
change("上 · mm",11)
p.get_by_label("显示 3 mm 安全线").check()
p.screenshot(path=str(out/"背面编辑.png"))
hit("应用排版")
hit("单卡牌背")
p.locator("dialog[open] input[type=file]").set_input_files("src-tauri/icons/128x128.png")
p.get_by_text("已嵌入",exact=False).wait_for()
hit("应用排版")
change("制作数量",6)
nav(4)
def mode(v):p.get_by_label("印刷方式").select_option(v)
mode("long")
p.get_by_label("每边出血").select_option("3")
p.get_by_label("裁切线").check()
p.get_by_text("全部 2 张 A4 · 4 页",exact=True).wait_for()
p.get_by_label("牌背预览").scroll_into_view_if_needed()
p.screenshot(path=str(out/"制作清单.png"))
for side in ("long","short"):
 mode(side)
 export("全部 PDF · 仅卡牌",side+".pdf")
 with fitz.open(out/(side+".pdf")) as pdf:
  assert len(pdf)==4
  for i,count in [(0,4),(2,3)]:
   front,back=pdf[i],pdf[i+1]
   a=front.get_image_info(hashes=True)
   z=back.get_image_info(hashes=True)
   assert len(a)==len(z)==count
   assert len(front.get_drawings())==8*count
   if i:assert z[0]["digest"]!=z[-1]["digest"]
   for r,s in zip(a,z):
    x,y,w,h=[k*25.4/72 for k in r['bbox']]
    u,v,U,V=[k*25.4/72 for k in s['bbox']]
    assert abs(w-x-69)<0.01 and abs(h-y-94)<0.01
    assert abs(x+U-210 if side=='long' else x-u)<.01
    assert abs(y+V-297 if side=='short' else y-v)<.01
export("导出 JSON","press.json")
d=json.loads((out/"press.json").read_text(encoding="utf8"))
poly=d['back']['layers'][-1]
assert abs(poly["w"]*.63-12.5)<.001 and abs(poly["x"]*.63-25.25)<.001
assert len(d["media"])==1
hit("← 启动台")
p.locator('input[type=file]').set_input_files(out/"press.json")
p.get_by_text("全部 2 张 A4 · 4 页",exact=True).wait_for()
assert not errors,errors
print("Duplex, crop marks, fractional mm, polygon, shared and custom back, JSON OK")
b.close()
