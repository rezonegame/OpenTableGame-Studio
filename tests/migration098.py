"""Playwright acceptance with two real single-file releases, each in a clean store."""
from pathlib import Path
from playwright.sync_api import sync_playwright,expect
import sys,json,tempfile
root=Path(__file__).resolve().parents[1]
old,new=[Path(x).resolve() for x in sys.argv[1:3]]
with sync_playwright() as pw, tempfile.TemporaryDirectory() as folder:
    b=pw.chromium.launch(channel="msedge",headless=True)
    file=Path(folder)/"studio.archive.json"
    def enter(path):
        global p
        p=b.new_page(offline=True,viewport=dict(width=1250,height=820))
        p.set_default_timeout(15000)
        p.goto(path.as_uri())
        p.locator(".firstSteps").wait_for()
    def hit(t):p.get_by_role("button",name=t,exact=True).first.click()
    def export():
        hit("备份与恢复")
        with p.expect_download() as dl:hit("导出整库备份")
        dl.value.save_as(file)
        report=json.loads(file.read_bytes())
        assert len(report["rows"])==1
        p.close()
        return report["rows"][0]["doc"]
    def restore(path):
        enter(path)
        hit("备份与恢复")
        p.locator("dialog[open] input[type=file]").set_input_files(file)
        p.once("dialog",lambda d:d.accept())
        hit("恢复为副本")
        p.get_by_text("已恢复 1 份草稿",exact=False).wait_for()
        p.reload()
        p.locator(".resumeDraft").click()
        expect(p.locator(".name")).to_have_value("极地车队验收")
    enter(old)
    data=json.loads((root/"examples/frost-rail.json").read_bytes())
    data.update(tool=4,title="极地车队验收")
    data["items"][0]["countLink"]={"formula":"价格*2"}
    p.locator(".intro input[type=file]").set_input_files(dict(name="sample.json",mimeType="application/json",buffer=json.dumps(data).encode()))
    expect(p.locator(".status").first).to_contain_text("已自动保存")
    hit("OpenTableGame Studio")
    source=export()
    restore(new)
    p.locator(".proofs summary").click()
    p.get_by_label("卡牌翻边方式").select_option("long")
    p.get_by_label("水平偏差 mm").fill("1.5")
    hit("应用背面修正")
    expect(p.locator(".status").first).to_contain_text("已自动保存")
    hit("OpenTableGame Studio")
    updated=export()
    restore(old)
    hit("OpenTableGame Studio")
    returned=export()
    for doc in [updated,returned]:
        assert doc["press"]["offset"]["x"]==1.5
        for key in ["items","atlas","rules","setup","sequence","media","variables"]:
            assert doc.get(key)==source.get(key),key
    print("PASS real offline backups 0.9.7 to 0.9.8 to 0.9.7 including binding, atlas and retained offset")
    b.close()