from playwright.sync_api import sync_playwright
from pathlib import Path
import os
os.chdir(Path(__file__).resolve().parents[1])
import fitz
w=sync_playwright().start()
b=w.chromium.launch(channel="msedge",headless=True)
p=b.new_page(viewport=dict(width=1180,height=740),offline=True)
p.set_default_timeout(30000)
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
import json,subprocess,time
data=subprocess.check_output(["node","--input-type=module","-e","import {create,piece} from './src/model.ts';const d=create(4);d.title='一千张印刷样例';d.items=Array.from({length:100},(_,i)=>({...piece('订单 '+(i+1),'card',0,0,'支付 {价格} 枚金币'),n:10}));console.log(JSON.stringify(d))"])
p.locator('input[type=file]').first.set_input_files(dict(name="1000.json",mimeType="application/json",buffer=data))
p.get_by_role("button",name="全部 PDF · 仅卡牌",exact=True).wait_for()
start=time.monotonic()
with p.expect_download(timeout=180000) as job:hit("全部 PDF · 仅卡牌")
job.value.save_as(out/"1000.pdf")
with fitz.open(out/"1000.pdf") as pdf:
    count=sum(len(page.get_image_info()) for page in pdf)
    print(count,"cards",len(pdf),"pages",round(time.monotonic()-start,2),"s")
    assert count==1000
assert not errors,errors
b.close()
w.stop()
