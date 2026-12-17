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
out=Path("output/0.1.14")
out.mkdir(exist_ok=True,parents=True)
def export(btn,path):
 with p.expect_download(timeout=15000) as j:hit(btn)
 j.value.save_as(out/path)
def nav(i):p.locator("nav button").nth(i+1).click()
hit("示例 · 陶器工坊")
nav(9)
hit("机制资料库")
lib=p.locator(".resources")
lib.get_by_role("searchbox").fill("资源转换")
hit("用作构思模板")
hit("保存方法副本")
export("导出方法包","个人方法.json")
assert len(json.loads((out/"个人方法.json").read_text(encoding="utf8"))["entries"])==1
hit("引导练习")
hit("搭配另一条资料")
lib.get_by_role("searchbox").fill("工人放置")
hit("与此资料组合")
answers=["决定何时用陶土换陶器，关注开窑失败的损失。","同一座窑每轮只能被一人使用。","选择开窑的玩家付 2 份陶土，其余玩家可采集。","连续抢到窑位者，下轮最后选择。","记录每位玩家连续两轮无法开窑的次数。"]
for i,a in enumerate(answers):
 p.get_by_label("练习回答").fill(a)
 if i<4:hit("下一步")
p.screenshot(path=str(out/"练习.png"))
export("导出练习 Markdown","构思练习.md")
assert all(a in (out/"构思练习.md").read_text(encoding="utf8") for a in answers)
hit("生成练习便签")
hit("记录关联试玩")
assert "试玩问题" in p.locator(".issuePick option:checked").inner_text()
nav(9)
hit("第 2 步")
assert p.get_by_label("练习回答").input_value()==answers[1]
hit("设计实验室 ↗")
hit("配置 A/B 对照")
def change(name,value):
 el=p.get_by_label(name,exact=True)
 el.fill(str(value))
 el.press("Tab")
change("观察轮数",4)
hit("运行对照")
metrics=p.locator(".metric")
metrics.first.wait_for()
print(metrics.all_inner_texts())
assert metrics.count()==2 and "100.0%" in metrics.first.inner_text() and "0.0%" in metrics.last.inner_text()
assert p.get_by_label("采土量",exact=True).input_value()=="2"
p.locator(".compare").scroll_into_view_if_needed()
p.screenshot(path=str(out/"试算.png"))
export("导出试算 Markdown","试算结果.md")
change("观察轮数",5)
assert metrics.count()==0
hit("运行对照")
hit("建立对照试玩问题")
hit("记录关联试玩")
assert "对照试玩" in p.locator(".issuePick option:checked").inner_text()
nav(3)
export("导出 JSON","陶器工坊-设计练习.json")
p.locator(".notice button").click()
hit("← 启动台")
p.locator("input[type=file]").set_input_files(out/"陶器工坊-设计练习.json")
assert p.get_by_label("观察轮数",exact=True).input_value()=="5"
nav(9)
hit("第 5 步")
assert p.get_by_label("练习回答").input_value()==answers[-1]
assert not errors,errors
b.close()
print("Guided pairing, experiment, Markdown, template, issues and JSON OK")
