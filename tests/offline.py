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
p.locator('.sample').click()
p.locator('nav button').nth(5).click()
def download(btn,path):
 with p.expect_download(timeout=12000) as job: hit(btn)
 job.value.save_as('portable/'+path)
 p.locator('.notice button').click()
download('全部 PDF · 仅卡牌','proof.pdf')
pdf=fitz.open('portable/proof.pdf')
def dims(r):return (round(r.width*25.4/72,2),round(r.height*25.4/72,2))
print('A4',dims(pdf[0].rect),'cards',[dims(fitz.Rect(i['bbox'])) for i in pdf[0].get_image_info()])
assert dims(pdf[0].rect)==(210,297) and len(pdf[0].get_image_info())==2
assert dims(fitz.Rect(pdf[0].get_image_info()[0]['bbox']))==(63,88)
p.on('dialog',lambda d:d.accept())
hit('确认全部制作完成')
el=p.get_by_label('交易价格 · 金币');el.fill('3');el.press('Tab')
download('仅补打 1 张','delta.pdf')
assert len(fitz.open('portable/delta.pdf')[0].get_image_info())==1
p.locator('nav button').nth(3).click()
assert '支付 3 枚金币' in p.locator('article').inner_text()
p.locator('nav button').nth(4).click()
assert '37.78%' in p.locator('main').inner_text()
p.locator('nav button').nth(6).click()
p.locator('textarea').first.fill('第一局结束')
hit('记录本轮')
download('导出 JSON','studio.json')
hit('← 启动台');p.reload()
p.locator('button.row').first.click()
assert '第一局结束' in p.locator('main').inner_text()
hit('← 启动台');p.locator('input[type=file]').set_input_files('portable/studio.json')
p.locator('nav button').nth(1).click()
hit('＋ 便签');hit('转为卡牌')
assert p.locator('.playing').count()==3
hit('← 启动台')
import json,uuid,time
d=json.loads(Path('portable/studio.json').read_text(encoding='utf8'))
d['tool']=0
d['items']=[dict(d['items'][0],id=str(uuid.uuid4()),x=i%40*275+30,y=i//40*186+30,title=f'便签 {i+1}') for i in range(1000)]
d['links']=[[d['items'][i]['id'],d['items'][i+1]['id']] for i in range(999)]
start=time.monotonic()
p.locator('input[type=file]').set_input_files(dict(name='1000.json',mimeType='application/json',buffer=json.dumps(d).encode()))
p.locator('.memo').first.wait_for()
print('Open ms',round((time.monotonic()-start)*1000),'DOM cards',p.locator('.memo').count(),'lines',p.locator('line').count())
p.mouse.move(250,180);p.mouse.down()
start=time.monotonic()
p.mouse.move(350,200,steps=30)
p.mouse.up()
print('30 drag steps ms',round((time.monotonic()-start)*1000))
p.wait_for_timeout(600)
p.reload();p.locator('.row').first.click()
print(p.locator('.memo').first.get_attribute('style'))

assert p.locator('.memo').count()<100
assert '130px' in p.locator('.memo').first.get_attribute('style')
print('PASS')
b.close()
w.stop()

