"""Exercise the 1.2.1 recovery UI in a disposable offline Edge profile."""
from pathlib import Path
from subprocess import check_output
import json
from playwright.sync_api import sync_playwright, expect

root = Path(__file__).resolve().parents[1]
out = root / "output/release121"
out.mkdir(parents=True, exist_ok=True)
raw = check_output(["node", "--input-type=module", "-e", """
import {create} from "./src/model.ts";
const group = crypto.randomUUID();
const rows = ["独立试作","冰川规则","冰川牌组","冰川计分"].map((title,i) => {
    const d=create(2);
    d.title=title;
    if (i) d.project={id:group,name:"冰川"};
    return d;
});
console.log(JSON.stringify(rows))
"""], cwd=root)
standalone, original, partial, missing = json.loads(raw)

def dump(value):
    return json.dumps(value, ensure_ascii=False, separators=(",",":"))

def row(d):
    return {"id": d["id"], "data": dump(d)}

journal = dump([row(dict(original, title="冰川规则修正版")), row(partial), row(missing)])
prefix = "otgs.v1:"
key = "otgs.pending.v1:pending-test"
seed = {prefix+d["id"]:dump(d) for d in [standalone,original,partial]}
seed[key] = journal
with sync_playwright() as pw:
    browser = pw.chromium.launch(channel="msedge",headless=True)
    page = browser.new_page(offline=True, viewport={"width":1120,"height":810})
    page.set_default_timeout(18000)
    errors=[]
    page.on("pageerror",lambda e:errors.append(str(e)))
    def button(label):
        return page.get_by_role("button", name=label, exact=True)
    def stored():
        return page.evaluate("Object.fromEntries(Object.entries(localStorage).filter(([k])=>k.startsWith('otgs.v1:')))")
    def upload(data):
        page.locator(".intro input[type=file]").set_input_files({"name":"Studio.pending.json","mimeType":"application/json","buffer":data.encode()})
    def screenshot(name):
        page.screenshot(path=out/(name+".png"))
    try:
        page.goto((root/"portable/index.html").as_uri())
        page.locator(".splash:not(.loading)").wait_for()
        page.evaluate("rows=>Object.entries(rows).forEach(([k,v])=>localStorage.setItem(k,v))",seed)
        page.reload()
        alert=page.get_by_label("待恢复项目",exact=True)
        expect(alert).to_be_visible()
        screenshot("recovery")
        button("查看原稿 · 冰川规则").click()
        expect(page.get_by_label("文档名",exact=True)).to_have_value("冰川规则")
        button("OpenTableGame Studio").click()
        button("重新检查").click()
        expect(alert.locator("[role=status]")).to_contain_text("检查完成")
        assert prefix+missing["id"] not in stored()
        assert stored()[prefix+original["id"]]==seed[prefix+original["id"]]
        with page.expect_download() as got:
            button("导出待恢复记录").click()
        assert got.value.path().read_bytes().decode()==journal
        button("隔离这组记录").click()
        expect(button("确认隔离")).to_be_disabled()
        button("取消").click()
        assert page.evaluate("k=>localStorage.getItem(k)", key)==journal
        page.set_viewport_size({"width":360,"height":812})
        button("隔离这组记录").click()
        page.get_by_role("checkbox",name="我已确认导出的记录文件保存在本机").check()
        screenshot("quarantine")
        button("确认隔离").click()
        expect(alert).not_to_be_visible()
        assert page.evaluate("k=>localStorage.getItem(k)",key) is None
        assert all(stored()[k]==v for k,v in seed.items() if k!=key)
        upload(journal)
        expect(button("恢复为副本")).to_be_visible()
        button("取消").click()
        assert len(stored())==3
        upload(journal)
        button("恢复为副本").click()
        expect(button("恢复为副本")).not_to_be_visible()
        recovered = [json.loads(v) for k,v in stored().items() if k not in seed]
        assert len(recovered)==3 and all(d["title"].endswith("恢复副本") for d in recovered)
        assert len({d["project"]["id"] for d in recovered})==1 and recovered[0]["project"]["id"]!=original["project"]["id"]
        assert all(stored()[k]==v for k,v in seed.items() if k!=key)
        page.evaluate("k=>localStorage.setItem(k,'{bad')",key)
        page.reload()
        expect(alert).to_contain_text("记录损坏")
        assert len(stored())==6
        assert page.locator("html").evaluate("e=>e.scrollWidth===e.clientWidth")
        screenshot("bad-record")
        assert not errors, errors
        print("Conflict, unaffected original, retry, export, confirmation, quarantine, independent copies and broken record OK",flush=True)
    except Exception:
        screenshot("recovery-error")
        print(errors,flush=True)
        raise
    finally:
        browser.close()
