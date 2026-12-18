from pathlib import Path
from playwright.sync_api import sync_playwright
import fitz,json,time,traceback
out=Path("output/0.3.0").resolve()
out.mkdir(parents=True,exist_ok=True)
errors=[]
url=Path("portable/index.html").resolve().as_uri()
w=sync_playwright().start(); b=w.chromium.launch(channel='msedge',headless=True)
def start(x=1280,y=800):
 global p
 p=b.new_page(viewport=dict(width=x,height=y),offline=True)
 p.set_default_timeout(18000)
 p.on("dialog",lambda d:(print("confirm",d.message[:85]),d.accept()))
 p.on("pageerror",lambda e:errors.append(str(e)))
 p.goto(url);p.locator(".tiles button").first.wait_for()
def btn(t):return p.get_by_role("button",name=t,exact=True)
def hit(t):btn(t).click()
def el(t):return p.get_by_label(t,exact=True)
def fill(t,v):e=el(t);e.fill(str(v));e.blur()
def nav(i):p.locator("nav button").nth(i+1).click()
def log(t):print(t,flush=True)
def info():log(p.locator("body").aria_snapshot()[-780:])
def shot(n):
 p.wait_for_timeout(220)
 p.screenshot(path=out/(n+".png"))
 log((n,p.evaluate("()=>[...document.querySelectorAll('main,aside,header,.docTabs,dialog[open],.launch')].map(v=>[v.tagName,v.scrollWidth-v.clientWidth,v.scrollHeight-v.clientHeight])")))
def save(t,n):
 with p.expect_download(timeout=45000) as a:hit(t)
 a.value.save_as(out/n)
 if p.locator(".notice button").count():p.locator(".notice button").click()
 if n.endswith("pdf"):
  with fitz.open(out/n) as pdf:log((n,[len(pg.get_image_info()) for pg in pdf]))
def load(n):p.locator('input[type=file]').first.set_input_files(out/n);p.locator("nav").wait_for()
def read(n):return json.loads((out/n).read_text(encoding="utf8"))
start()

load(Path("examples/lighthouse.json").resolve())
nav(4)
save("全部 PDF · 仅卡牌","a2.pdf")
fill("交易价格 · 金币",3)
save("全部 PDF · 仅卡牌","a3.pdf")
hit("确认全部制作完成")
hit("确认全部制作完成")
assert btn("仅补打 0 张").count()
nav(5)
el("试玩批次").select_option(index=2)
fill("试玩目标","旧版验证")
hit("开始计时");hit("新回合 0")
fill("试玩笔记","平手规则");hit("记录本轮");hit("结束并存档")
save("导出 JSON","session.json")
d=read("session.json")
assert d["sessions"][0]["price"]==2 and d["plays"][1]["price"]==2
assert "平手规则" in d["sessions"][0]["events"][-1]["name"]
nav(6);p.locator("main .tabs button").first.click()
nav(10);hit("按人数铺设");nav(6);hit("4 人标准局")
nav(2);save("导出 Markdown","cross.md")
md=(out/"cross.md").read_text(encoding="utf8")
assert "玩家 4" in md and "2 张补给" in md and "187 × 17" in md
nav(3)
def lab():p.locator("summary").filter(has_text="专项分析").click()
lab();hit("实际牌库")
assert "请选择目标牌" in p.locator("main").inner_text()
p.locator("details").filter(has_text="专项分析").get_by_text("补给 × 2",exact=False).first.click()
hit("保存试算快照")
nav(10)
assert "187 × 17" in el("桌面配件").inner_text()
p.locator(".felt img").first.wait_for()
save("导出开局图","table.png")
shot("table")
nav(3);lab();hit("按现状重算")
assert "46.43%" in p.locator("main").inner_text()
hit("设计对象");fill("查找设计对象","补给")
hit("带数量引用");save("导出 Markdown","refs.md")
assert "2 × 补给" in (out/"refs.md").read_text(encoding="utf8")
p.set_viewport_size(dict(width=780,height=560));nav(10);shot("small")
box=p.locator(".felt").bounding_box()
assert box["y"]+box["height"]<=560,box
assert not errors,errors
b.close();w.stop()
