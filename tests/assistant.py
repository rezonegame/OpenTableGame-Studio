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
p.add_init_script("""
window.isTauri=true;window.requests=[]
window.__TAURI_INTERNALS__={metadata:{currentWindow:{label:"main"}},transformCallback:()=>1,invoke:async(cmd,args)=>{
 if(cmd==="read_drafts")return []
 if(cmd==="write_draft")return "rev"
 if(cmd==="update_info")return {version:"0.2.0",build:1,channel:"nightly"}
 if(cmd==="suggest"){window.requests.push(args);return "保留原规则，增加一轮观察"}
}}
""")
p.goto(Path('portable/index.html').resolve().as_uri())
p.wait_for_selector('button')
def hit(t):p.get_by_role("button",name=t,exact=True).click()
def snap():print(p.locator('body').aria_snapshot()[:900])

errors=[]
p.on("pageerror",lambda e:errors.append(str(e)))
p.on("dialog",lambda d:d.accept())
out=Path("output/0.2.0")
out.mkdir(parents=True,exist_ok=True)
hit("设置")
hit("自定义")
p.get_by_label("模型",exact=True).fill("mock")
hit("保存并开启")
p.locator(".tiles button").first.click()

hit("设计助手")
p.get_by_label("请求结束清除密钥").check()
p.get_by_label("设计问题",exact=True).fill("先手问题")
p.get_by_label("本次密钥",exact=False).fill("example-token")
assert p.evaluate("requests.length")==0
hit("确认发送")
p.wait_for_function("requests.length===1")
assert p.evaluate("requests[0].prompt")=="先手问题"
assert p.get_by_label("本次密钥",exact=False).input_value()==""
assert p.get_by_role("button",name="预览修改").is_disabled()
p.locator("dialog").filter(has_text="请求预览").get_by_role("button",name="关闭").click()
p.locator("nav button").nth(3).click()
assert "保留原规则" not in p.get_by_label("规则正文").input_value()
assert not errors,errors
print("Mock desktop request isolated, credentials cleared and read-only default passed")
b.close()
w.stop()
