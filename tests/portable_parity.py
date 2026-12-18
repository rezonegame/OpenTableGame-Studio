"""Offline storage and consent checks against the single HTML, without a live model."""
from pathlib import Path
from playwright.sync_api import sync_playwright, expect
from tempfile import TemporaryDirectory
import json
import subprocess

root = Path(__file__).resolve().parents[1]
docs = json.loads(subprocess.check_output(["node", "tests/project-sample.mjs"], cwd=root))
with sync_playwright() as pw, TemporaryDirectory() as folder:
    browser = pw.chromium.launch(channel="msedge", headless=True)
    p = browser.new_page(viewport=dict(width=390,height=844), has_touch=True,is_mobile=True)
    p.set_default_timeout(6000)
    calls, errors = [], []
    p.on("pageerror",lambda e:errors.append(str(e)))
    def mock(r):
        assert r.request.url == "https://model.invalid/chat"
        calls.append(r.request.post_data_json)
        r.fulfill(json={"choices":[{"message":{"content":"增加交易费用"}}]},
                  headers={"Access-Control-Allow-Origin":"*"})
    p.route("**/*",lambda r: r.continue_() if r.request.url.startswith("file:") else mock(r))
    def hit(t):
        p.get_by_role("button",name=t,exact=True).tap()
    p.goto((root/"portable/index.html").as_uri())
    hit("设置")
    hit("自定义")
    d = p.locator("dialog[open]")
    d.locator("input[type=url]").fill("https://model.invalid/chat")
    d.get_by_placeholder("输入服务使用的模型名").fill("local")
    hit("保存并开启")
    p.locator(".tiles button").first.tap()
    hit("更多")
    hit("设计助手")
    d.get_by_label("请求结束清除密钥").check()
    d.locator("input[type=password]").fill("temporary-test")
    d.locator("textarea").first.fill("交易如何调整？")
    p.once("dialog",lambda dialog:dialog.dismiss())
    hit("确认发送")
    assert not calls
    expect(d.locator("input[type=password]")).to_have_value("")
    p.once("dialog",lambda dialog:dialog.accept())
    hit("确认发送")
    expect(d.locator("textarea").last).to_have_value("增加交易费用")
    assert len(calls)==1 and calls[0]["messages"][-1]["content"]=="交易如何调整？"
    assert d.get_by_role("button",name="批准写入").is_disabled()
    d.get_by_label("批准方式").select_option(label="新增便签")
    p.once("dialog",lambda dialog:dialog.accept())
    hit("批准写入")
    expect(p.locator(".memo")).to_have_count(2)
    hit("撤销")
    expect(p.locator(".memo")).to_have_count(1)
    print("PASS assistant consent, request scope, secret clearing, approval and undo")
    p.context.set_offline(True)
    hit("OpenTableGame Studio")
    p.wait_for_timeout(500)
    p.evaluate("localStorage.clear()")
    p.reload()
    p.locator(".tiles").wait_for()
    file = Path(folder)/"test.json"
    rows = [dict(doc=doc,history=[]) for doc in docs]
    rows[0]["history"]=[dict(label="上次",at=1,locked=True,data=json.dumps(docs[0]))]
    a = dict(format="otgs.archive/1",created=1,rows=rows,personal=dict(
        resources=dict(stars=[],disabled=[],packs=[]),library=[],stock=[dict(id="gold",name="铜币",count=3)],
        calculators=[],space=None))
    file.write_text(json.dumps(a),encoding="utf-8")
    hit("备份与恢复")
    p.evaluate("""()=>{const set=Storage.prototype.setItem;let writes=0;
      Storage.prototype.setItem=function(k,v){
        if(k.startsWith("otgs.v1:") && ++writes>1)throw new DOMException("Quota","QuotaExceededError");
        return set.call(this,k,v)
      }}""")
    d.locator("input[type=file]").set_input_files(file)
    p.once("dialog",lambda dialog:dialog.accept())
    hit("恢复为副本")
    d.get_by_text("浏览器空间不足",exact=False).wait_for()
    assert not p.evaluate("Object.keys(localStorage).some(k=>k.startsWith('otgs.v1:')||k==='studio.stock')")
    print("PASS injected quota failure rolled back drafts and inventory")
    p.reload()
    docs[2]["rules"] = "山谷" * 3100000
    file.write_text(json.dumps(docs[2],ensure_ascii=False),encoding="utf-8")
    p.locator(".intro input[type=file]").set_input_files(file)
    p.wait_for_function("Object.keys(localStorage).some(k=>localStorage[k].startsWith('otgs.large:'))",timeout=30000)
    p.reload()
    hit("备份与恢复")
    with p.expect_download(timeout=30000) as dl:
        hit("导出整库备份")
    dl.value.save_as(file)
    assert json.loads(file.read_bytes())["rows"][0]["doc"]["rules"] == docs[2]["rules"]
    assert not errors, errors
    print("PASS large draft persisted through IndexedDB, reload and offline export")
    browser.close()
