"""Check RC1 document input, invalid preferences and unavailable browser storage in disposable profiles."""
from pathlib import Path
import json, sys
from playwright.sync_api import sync_playwright, expect

root = Path(__file__).resolve().parents[1]
url = (root / "output/1.1-preview/Studio-1.1-preview.html").as_uri()
prefix = "otgs.preview.1.1.0-dev.1:"
if "--release" in sys.argv:
    url = (root / "portable/index.html").as_uri()
    prefix = ""
with sync_playwright() as pw:
    b = pw.chromium.launch(channel="msedge", headless=True)
    page = b.new_page(offline=True)
    page.set_default_timeout(10000)
    errors = []
    page.on("pageerror", lambda e: errors.append(str(e)))
    page.goto(url)
    # Seed this disposable browser profile only, including a broken record.
    prefs = {"active": [11, 3, 0], "saved": [{"name":"旅程", "ids":[11, 0]}], "compact":False}
    page.evaluate("([k,raw])=>localStorage.setItem(k,raw)", [prefix+"otgs.space", json.dumps(prefs)])
    page.reload()
    page.locator(".tasks button").get_by_text("写规则",exact=True).click()
    assert page.locator("nav button[aria-current]").get_attribute("aria-label")=="规则书"
    assert page.locator("nav button[aria-label='固定到当前作品']").count()==1
    assert page.locator("nav button[aria-label='卡牌设计']").count()==0
    page.locator("textarea.rules").fill("旧版规则副本")
    page.wait_for_function("document.querySelector('.status').innerText.includes('已自动保存')")
    page.keyboard.press("Control+o")
    page.locator(".resumeDraft").wait_for()
    page.locator("input[type=file]").first.set_input_files(root / "examples/tidal-council-05.json")
    page.locator(".workspace").wait_for()
    page.wait_for_function("document.querySelector('.status').innerText.includes('已自动保存')")
    page.keyboard.press("Control+o")
    page.locator(".resumeDraft").wait_for()
    page.evaluate("""prefix=>{
      localStorage.setItem(prefix+'otgs.space','{broken');
      localStorage.setItem(prefix+'otgs.v1:bad','[broken');
    }""",prefix)
    page.reload()
    page.locator(".damageBox").wait_for()
    assert page.locator(".splash.caution").count()==1
    assert page.locator(".launchpad .row").count()==2
    page.get_by_role("button",name="重新选择").click()
    page.locator(".manager .actions button").get_by_text("仅画板",exact=True).click()
    page.locator(".manager").get_by_text("完成",exact=True).click()
    assert page.evaluate("k=>localStorage.getItem(k)",prefix+"otgs.space.unreadable")=="{broken"
    assert page.evaluate("k=>localStorage.getItem(k)",prefix+"otgs.v1:bad")=="[broken"
    assert page.evaluate("k=>JSON.parse(localStorage.getItem(k)).active",prefix+"otgs.space")==[0]
    page.close()
    p=b.new_page(offline=True)
    p.on("pageerror", lambda e: errors.append(str(e)))
    p.add_init_script("""Object.defineProperty(window,'localStorage',
        {get(){throw new DOMException('blocked','SecurityError')}})""")
    p.goto(url)
    expect(p.locator(".splash.caution")).to_contain_text("无法读取")
    p.locator(".tasks button").get_by_text("写规则",exact=True).click()
    p.locator("textarea.rules").fill("需要救援的规则")
    p.locator(".saveAlert").first.click()
    expect(p.locator("dialog.rescue")).to_contain_text("导出救援副本")
    assert not errors,errors
    print("Legacy tool order, import, preferences recovery, damaged drafts and rescue OK")
    b.close()