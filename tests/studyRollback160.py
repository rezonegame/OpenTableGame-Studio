"""Exercise a real 1.6 data file on 1.6, 1.5, then 1.6 again in private offline browser contexts."""
from pathlib import Path
from playwright.sync_api import sync_playwright,expect
import sys,json
root=Path(__file__).resolve().parents[1]
new=Path(sys.argv[1]).resolve() if len(sys.argv)>1 else root/'portable/index.html'
old=root/'output/release150/Studio-Portable.html'
fixture=root/'docs/examples/frost-study.json'
if not old.exists():raise RuntimeError("Provide the 1.5.0 release under output/release150 first.")
doc=json.loads(fixture.read_bytes())
# Opening an independent JSON copy has always archived print history:
# no imported output is proof that stock is available on this machine.
for r in doc["runs"]:r["archive"]=True
keys=['forms','goals','decisions','sessions','plays','goalId','items','runs']
with sync_playwright() as pw:
    browser=pw.chromium.launch(channel='msedge',headless=True)
    raw=fixture.read_bytes()
    for i,f in enumerate((new,old,new)):
        p=browser.new_page(offline=True,viewport={"width":360,"height":812},has_touch=True)
        p.goto(f.as_uri())
        p.locator(".intro input[type=file]").set_input_files(dict(name="frost-study.json",mimeType="application/json",buffer=raw))
        p.locator(".playSession").wait_for()
        if i!=1:
            p.get_by_role("button",name="复测对照",exact=True).tap()
            expect(p.locator(".study160")).to_contain_text("还需换一组新玩家")
            expect(p.locator(".study160")).to_contain_text("2.0 / 5")
            p.get_by_role("button",name="返回",exact=True).tap()
        with p.expect_download() as job:
            p.get_by_role("button",name="导出 JSON",exact=True).click()
        raw=job.value.path().read_bytes()
        result=json.loads(raw)
        for k in keys:
            assert result[k]==doc[k],k
        print(f.name,i,"offline reimport: original and revised card, two editions, goals, forms, decisions and plays intact",flush=True)
        p.close()
    browser.close()
