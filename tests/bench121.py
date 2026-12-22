"""Pass a short run label (before or after) to compare offline 2005-card input samples."""
import json
import re
import statistics
import sys
from playwright.sync_api import sync_playwright
from large121 import OUT, exercise


def measure(page, field, shot, tag, errors):
    assert len(sys.argv)==2 and re.fullmatch("[A-Za-z0-9_-]{1,40}",sys.argv[1])
    results = []
    for mode in ["single","split"]:
        if mode=="split":
            page.keyboard.press("F9")
            field("副视图卡名").wait_for()
            shot(sys.argv[1]+"-batch")
        el=field("配件内容").first
        el.focus()
        el.fill("雪原")
        page.locator('.status[data-state="已自动保存"]').wait_for()
        samples=el.evaluate("""async el=>{
            const samples=[]
            for(let i=0;i<24;i++) {
                await new Promise(resolve=>requestAnimationFrame(resolve))
                const start=performance.now()
                el.value+='牌'
                el.dispatchEvent(new Event('input',{bubbles:true}))
                await new Promise(resolve=>requestAnimationFrame(resolve))
                samples.push(performance.now()-start)
            }
            return samples.slice(4)
        }""")
        page.locator('.status[data-state="已自动保存"]').wait_for()
        assert el.input_value()=="雪原"+"牌"*24
        results.append({"mode":mode,"p50":round(statistics.median(samples),1),"p95":round(sorted(samples)[-2],1),"heap":page.evaluate("performance.memory?.usedJSHeapSize"),"frames":samples})
        print(tag,mode,results[-1]["p50"],results[-1]["p95"],results[-1]["heap"],flush=True)
    (OUT / (sys.argv[1]+"-"+tag+"-bench.json")).write_text(json.dumps(results))
    assert not errors, errors


if __name__ == "__main__":
    with sync_playwright() as pw:
        browser = pw.chromium.launch(channel="msedge",headless=True,args=["--enable-precise-memory-info"])
        for portable in (False, True):
            exercise(browser, portable, measure)
        browser.close()
