"""Run after npm run build and npm run portable. Only the OS bridge is stubbed."""
import json
from contextlib import ExitStack
import subprocess
import tempfile
import threading
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

from playwright.sync_api import sync_playwright

root = Path(__file__).resolve().parents[1]
portable = (root / "portable/index.html").as_uri()


class Handler(SimpleHTTPRequestHandler):
    def log_message(self, *args):
        pass


def button(page, name):
    return page.get_by_role("button", name=name, exact=True)


def load(page, file):
    page.locator('.intro input[type=file]').set_input_files(file)
    page.locator('.name').wait_for()


def package(page, file):
    button(page, "项目与素材").click()
    page.locator("dialog input[type=file]").set_input_files(file)
    page.locator("dialog .doc").nth(2).wait_for()


with sync_playwright() as pw, tempfile.TemporaryDirectory() as folder, ThreadingHTTPServer(
    ("127.0.0.1", 0), partial(Handler, directory=root / "dist")
) as server, ExitStack() as cleanup:
    threading.Thread(target=server.serve_forever, daemon=True).start()
    cleanup.callback(server.shutdown)
    browser = pw.chromium.launch(channel="msedge", headless=True)
    phone = browser.new_page(is_mobile=True, has_touch=True, offline=True)
    pc = browser.new_page()
    errors = []
    for page in [pc, phone]:
        page.set_default_timeout(6500)
        page.on("pageerror", lambda e: errors.append(str(e)))
    pc.add_init_script("""
        window.isTauri = true;
        window.__TAURI_INTERNALS__ = {
          metadata:{currentWindow:{label:"main"}}, transformCallback:()=>1,
          invoke:async(cmd,args)=>{
            if(cmd==="update_info")return {version:"1.0.0-rc.1",build:46,channel:"nightly"};
            if(cmd==="read_drafts")return [];
            window.files ??= {};
            const key=cmd.slice(cmd.indexOf("_")+1)+(args?.id||"");
            if(["read_versions","read_stock","read_library","read_resources"].includes(cmd))
              return window.files[key] ?? (cmd==="read_resources"?"":"[]");
            if(["write_versions","write_stock","write_library","write_resources"].includes(cmd))
              window.files[key]=args.data;
            if(cmd==="write_group")return args.rows.map(()=>"saved");
            if(cmd==="export_file"){
              window.saved=JSON.parse(args.archive ?? new TextDecoder().decode(new Uint8Array(args.bytes)));
              return true;
            }
          }
        };
    """)
    pc.goto(f"http://127.0.0.1:{server.server_port}/")
    phone.goto(portable)
    for width, height in [(320,640),(844,390),(768,1024),(390,844)]:
        phone.set_viewport_size(dict(width=width,height=height))
        phone.locator(".tiles").wait_for()
        assert phone.evaluate("document.body.scrollWidth") <= width
        button(phone, "示例 · 雪线远征").tap()
        for i in range(1, 13):
            button(phone, "收放导航").tap()
            phone.locator("nav button").nth(i).tap()
            assert not phone.locator("nav").is_visible()
            assert phone.evaluate("document.body.scrollWidth") <= width
        button(phone, "显示属性").tap()
        phone.locator("aside .closeProps").tap()
        button(phone, "更多").tap()
        button(phone, "专注模式").tap()
        assert not phone.locator("header").first.is_visible()
        button(phone, "更多").tap()
        button(phone, "退出专注").tap()
        if width != 390:
            button(phone, "OpenTableGame Studio").tap()
    print("Four touch layouts, twelve components, drawers and focus passed")
    path = Path(folder) / "trip.json"
    phone.locator(".name").fill("雪线 · 手机")
    with phone.expect_download() as download:
        button(phone, "导出 JSON").tap()
    download.value.save_as(path)
    load(pc, path)
    assert pc.locator(".name").input_value() == "雪线 · 手机"
    pc.locator(".name").fill("雪线 · 桌面")
    button(pc, "导出 JSON").click()
    pc.wait_for_function("window.saved?.title === '雪线 · 桌面'")
    data = pc.evaluate("window.saved")
    assert data["items"] == json.loads(path.read_bytes())["items"]
    path.write_text(json.dumps(data), encoding="utf-8")
    button(phone, "OpenTableGame Studio").tap()
    load(phone, path)
    assert phone.locator(".name").input_value() == data["title"]
    print("Document round trip passed")
    docs = json.loads(subprocess.check_output(["node", "tests/project-sample.mjs"], cwd=root))
    phone.evaluate("ds=>ds.forEach(d=>localStorage.setItem('otgs.v1:'+d.id,JSON.stringify(d)))", docs)
    phone.reload()
    button(phone, "项目与素材").tap()
    phone.get_by_label("项目名称").fill("河谷渡口")
    phone.get_by_label("港口订单", exact=False).check()
    button(phone, "复制到项目 · 3 份").tap()
    phone.locator("dialog .doc").nth(2).wait_for()
    with phone.expect_download() as download:
        button(phone, "导出项目包").tap()
    download.value.save_as(path)
    pc.reload()
    package(pc, path)
    button(pc, "导出项目包").click()
    pc.wait_for_function("window.saved?.docs?.length === 3")
    data = pc.evaluate("window.saved")
    assert len(data["images"]) == 1
    path.write_text(json.dumps(data), encoding="utf-8")
    phone.evaluate("localStorage.clear()")
    phone.reload()
    package(phone, path)
    copies = phone.evaluate("Object.keys(localStorage).filter(k=>k.startsWith('otgs.v1:')).map(k=>JSON.parse(localStorage[k]))")
    d = {v["title"]:v for v in copies}
    assert d["港口订单"]["items"][0]["reference"]["doc"] == d["河谷地图"]["id"]
    assert d["河谷地图"]["items"][0]["reference"]["doc"] == d["渡口规则"]["id"]
    assert d["河谷地图"]["media"] == docs[1]["media"]
    assert d["河谷地图"]["assets"] == docs[1]["assets"]
    phone.evaluate("""()=>{localStorage["studio.stock"]=JSON.stringify([{id:"brass",name:"铜币",count:36}]);
        localStorage["otgs.resources"]=JSON.stringify({stars:["core/test"],disabled:[],packs:[]})}""")
    phone.reload()
    button(phone, "备份与恢复").tap()
    with phone.expect_download() as download:
        button(phone, "导出整库备份").tap()
    download.value.save_as(path)
    archive = json.loads(path.read_bytes())
    assert len(archive["rows"]) == 3
    row = archive["rows"][0]
    row["history"] = [dict(at=123,locked=True,label="冻结",data=json.dumps(row["doc"]))]
    path.write_text(json.dumps(archive), encoding="utf-8")
    pc.reload()
    for target in [pc,phone]:
        if target == phone:
            phone.reload()
        button(target,"备份与恢复").click()
        target.locator("dialog[open] input[type=file]").set_input_files(path)
        target.once("dialog", lambda dialog: dialog.accept())
        button(target,"恢复为副本").click()
        target.get_by_text("已恢复 3 份草稿",exact=False).wait_for()
        if target == pc:
            button(pc,"导出整库备份").click()
            pc.wait_for_function("window.saved?.format === 'otgs.archive/1'")
            result = pc.evaluate("window.saved")
            assert result["personal"]["stock"][0]["count"] == 36
            assert result["personal"]["resources"]["stars"] == ["core/test"]
            path.write_text(json.dumps(result), encoding="utf-8")
    with phone.expect_download() as download:
        button(phone,"导出整库备份").tap()
    download.value.save_as(path)
    final = json.loads(path.read_bytes())
    assert len(final["rows"]) == 6
    assert len(set(r["doc"]["project"]["id"] for r in final["rows"])) == 2
    old = next(r for r in final["rows"] if r["history"])
    assert old["history"][0]["locked"]
    assert json.loads(old["history"][0]["data"])["id"] == old["doc"]["id"]
    print("Archive round trip with project isolation, personal data and locked history passed")
    assert not errors, errors
    print("Project round trip with linked documents and embedded media passed")
    browser.close()
