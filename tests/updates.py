"""UI protocol checks, using a local bridge stub. Run after npm run portable."""
from pathlib import Path
from playwright.sync_api import sync_playwright

with sync_playwright() as pw:
    browser = pw.chromium.launch(channel="msedge", headless=True)
    page = browser.new_page(offline=True, viewport={"width": 850, "height": 650})
    page.set_default_timeout(4000)
    page.add_init_script("""
      window.isTauri=true;
      localStorage.setItem("studio.channel","nightly");
      window.calls=[];
      window.__TAURI_INTERNALS__={
        metadata:{currentWindow:{label:'main'}},transformCallback:()=>1,
        invoke:async(cmd,args)=>{
          window.calls.push([cmd,args]);
          if(cmd==='read_drafts')return [];
          if(cmd==='update_info')return {version:'0.1.1',build:4,channel:'nightly',rollback:true};
          if(cmd==='update_check'){
            if(args.offline)throw Error('更新签名不可信');
            return {version:'0.1.2',build:5,channel:args.channel,notes:'验证更新',size:9060000};
          }
          if(cmd==='update_apply')throw Error('新版启动失败，已保留原版本');
        }
      }
    """)
    page.goto((Path(__file__).resolve().parents[1]/'portable/index.html').as_uri())
    def hit(text):
        page.get_by_role('button', name=text, exact=True).click()
    def count(name):
        return page.evaluate('name=>calls.filter(c=>c[0]===name).length', name)
    hit('版本与更新')
    assert count('update_check') == 0
    assert page.locator('select').input_value()=='stable'
    hit('检查更新')
    page.get_by_text('验证更新').wait_for()
    assert count('update_apply') == 0
    page.once('dialog', lambda d:d.dismiss())
    hit('确认升级并重启')
    assert count('update_apply') == 0
    page.once('dialog', lambda d:d.accept())
    hit('确认升级并重启')
    page.get_by_text('新版启动失败',exact=False).wait_for()
    assert count('update_apply') == 1
    hit('导入离线包')
    page.get_by_text('更新签名不可信',exact=False).wait_for()
    assert not page.get_by_role('button',name='确认升级并重启').count()
    page.locator('select').select_option('nightly')
    page.get_by_role('checkbox').check()
    page.reload()
    hit('有新版本')
    assert count('update_check') == 1
    assert page.locator('select').input_value()=='nightly'
    hit('关闭')
    page.locator('.sample').click()
    assert not page.locator('.launch-update').is_visible()
    print('PASS default offline, consent, failed boot, signature error, startup check, channel and editor isolation')
    browser.close()
