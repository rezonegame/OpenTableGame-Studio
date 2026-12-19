"""Offline editing, write counts, conflict recovery and touch regression."""
from pathlib import Path
import json, subprocess, sys
from playwright.sync_api import sync_playwright, expect

root = Path(__file__).resolve().parents[1]
html = Path(sys.argv[1] if len(sys.argv)>1 else "portable/index.html").resolve()
out = root/"output/playwright/studio-093"
out.mkdir(exist_ok=True,parents=True)
sample = json.loads(subprocess.check_output(["node","tests/project-sample.mjs"],cwd=root))[2]
sample["rules"] *= 1600
with sync_playwright() as pw:
    b = pw.chromium.launch(channel="msedge",headless=True)
    p = b.new_page(viewport=dict(width=390,height=844),is_mobile=True,has_touch=True)
    p.set_default_timeout(5000)
    p.add_init_script("""{
      const stringify=JSON.stringify, write=Storage.prototype.setItem;
      window.metrics={writes:0,serializations:0};
      JSON.stringify=function(d,...rest) {
        if(d?.version===1 && d?.items && d?.plays) metrics.serializations++;
        return stringify.call(this,d,...rest)
      };
      Storage.prototype.setItem=function(k,v){
        if(k.startsWith('otgs.v1:')){
          window.key=k;
          if(window.blocked)throw Error('测试写入失败');
          metrics.writes++
        }
        return write.call(this,k,v)
      };
    }""")
    p.goto(html.as_uri())
    p.context.set_offline(True)
    def create(title):
        sample["title"]=title
        p.locator(".intro input[type=file]").set_input_files(dict(name="draft.json",mimeType="application/json",buffer=json.dumps(sample).encode()))
        expect(p.locator(".name")).to_have_value(title)
        p.wait_for_timeout(500)
    create("渡口规则")
    p.evaluate("window.metrics={writes:0,serializations:0}")
    title=p.locator(".name")
    for i in range(3):
        title.fill("渡口修订"+str(i))
        p.wait_for_timeout(500)
    for _ in range(5):
        p.keyboard.press("Control+s")
    p.wait_for_timeout(400)
    result=p.evaluate("metrics")
    print(html,len(sample['rules']),result,flush=True)
    p.screenshot(path=out/(html.parent.name+".png"))
    if "--baseline" in sys.argv:
        sys.exit(0)
    assert result["writes"]==3 and result["serializations"]<=3
    p.locator(".historyTools button").first.tap()
    expect(title).to_have_value("渡口修订1")
    p.locator(".historyTools button").last.tap()
    expect(title).to_have_value("渡口修订2")
    p.evaluate("window.blocked=true")
    title.fill("救援副本")
    alert=p.locator(".saveAlert")
    expect(alert).to_be_visible()
    p.evaluate("window.blocked=false")
    alert.tap()
    p.get_by_role("button",name="重试保存").tap()
    expect(alert).to_have_count(0)
    p.evaluate("""()=>{const d=JSON.parse(localStorage[key]); if(d.title!=='救援副本') throw Error();
        d.title='另一窗口';window.other=key;localStorage[key]=JSON.stringify(d)}""")
    title.fill("我的版本")
    expect(alert).to_be_visible()
    p.get_by_label("新建或打开文档").tap()
    create("独立文档")
    p.get_by_role("button",name="更多",exact=True).tap()
    expect(p.locator(".tabChoice option")).to_have_count(2)
    p.locator(".toolMenu").get_by_role("button",name="关闭",exact=True).tap()
    p.keyboard.press("Control+k")
    p.locator(".manager input[type=search]").fill("打印 PDF")
    expect(p.locator(".manager .cmd")).to_have_count(1)
    expect(p.locator(".manager .cmd")).to_contain_text("制作清单")
    p.get_by_label("关闭面板",exact=True).tap()
    alert.tap()
    with p.expect_download() as download:
        p.get_by_role("button",name="导出救援副本").tap()
    saved=json.loads(download.value.path().read_bytes())
    assert saved["title"]=="我的版本" and saved["rules"]==sample["rules"]
    assert p.evaluate("JSON.parse(localStorage[other]).title")=="另一窗口"
    assert p.evaluate("document.documentElement.scrollWidth<=innerWidth")
    p.locator(".rescue").get_by_role("button",name="关闭",exact=True).tap()
    p.locator(".tabStrip [aria-current]").press("Home")
    expect(title).to_have_value("我的版本")
    p.locator(".tabStrip [aria-current]").press("ArrowRight")
    expect(title).to_have_value("独立文档")
    print("PASS touch undo/redo, retry, external conflict, recovery across documents")
    b.close()
