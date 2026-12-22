"""Run node tests/rollback130.mjs, then both builds. Browser contexts are disposable."""
from pathlib import Path
from urllib.parse import urlsplit
import json
from playwright.sync_api import expect, sync_playwright

ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / "output" / "restore130"
OUT.mkdir(parents=True, exist_ok=True)
ARCHIVE = ROOT / "output" / "rollback130" / "duplex.json"

# Simulate a Windows interruption after the journal and first draft reached disk.
# The real startup reader validates the entire payload before requesting replay.
BRIDGE = """
window.isTauri = true;
window.__TAURI_INTERNALS__ = {
  metadata:{currentWindow:{label:'main'}}, transformCallback:()=>1,
  invoke: async (cmd,args={}) => {
    const key = cmd.slice(cmd.indexOf('_')+1) + (args.id || '');
    const storage = sessionStorage;
    if (cmd === 'read_drafts') {
      const staged = storage.staged;
      if (args.replay && staged) {
        if (args.replay !== 'receipt') throw Error('wrong replay');
        storage.committed = staged;
        delete storage.staged;
      }
      const rows = JSON.parse(storage.committed || storage.staged || '[]');
      return {
        rows: rows.slice(0, storage.staged ? 1 : rows.length).map(s=>[JSON.parse(s).id,'rev',s]),
        pending: storage.staged ? {id:'receipt',data:storage.staged,canExport:true} : null,
      };
    }
    if (cmd === 'write_group') {
      storage.writes = Number(storage.writes || 0)+1;
      storage.staged = JSON.stringify(args.rows);
      throw Error('interrupted batch');
    }
    if (['read_stock','read_resources','read_versions','read_library'].includes(cmd))
      return storage[key] ?? (cmd==='read_resources' ? '' : '[]');
    if (['write_stock','write_resources','write_versions','write_library'].includes(cmd)) {
      if ('expected' in args && args.expected!==(storage[key] ?? (cmd==='write_resources' ? '' : '[]')))
        throw Error('revision conflict');
      storage[key] = args.data;
    }
  }
};
"""


def exercise(browser, portable):
    tag = "portable" if portable else "desktop"
    page = browser.new_page(viewport=dict(width=360 if portable else 1280, height=812),
                            has_touch=portable, offline=portable)
    page.set_default_timeout(35000)
    expect.set_options(timeout=15000)
    errors = []
    page.on("pageerror", lambda e: errors.append(str(e)))

    def route(request):
        url = urlsplit(request.request.url)
        if url.scheme in ("file", "data", "blob"):
            request.continue_()
        elif not portable and url.netloc == "localhost":
            path = (ROOT / "dist" / url.path.lstrip("/")).resolve()
            assert ROOT / "dist" in path.parents
            request.fulfill(path=path)
        else:
            errors.append(request.request.url)
            request.abort()

    def button(name):
        return page.get_by_role("button", name=name, exact=True)

    def choose():
        button("备份与恢复").click()
        page.locator("dialog[open] input[type=file]").set_input_files(ARCHIVE)
        page.get_by_text("恢复预览", exact=True).wait_for()

    def start():
        page.once("dialog", lambda d: d.accept())
        button("恢复为副本").click()

    def shot(name):
        box = page.locator("dialog[open]")
        assert box.evaluate("e=>e.scrollWidth<=e.clientWidth+1")
        page.screenshot(path=OUT / f"restore-{tag}-{name}.png")

    page.route("**/*", route)
    if not portable:
        page.add_init_script(BRIDGE)
    try:
        page.goto((ROOT/"portable/index.html").as_uri() if portable else "http://localhost/index.html")
        choose()
        shot("preview")
        if portable:
            page.evaluate("""()=>{
              const write=Storage.prototype.setItem;
              let count=0;
              Storage.prototype.setItem=function(key,value){
                if (key.startsWith('otgs.v1:') && ++count===2) throw Error('Quota');
                write.call(this,key,value);
              };
            }""")
            start()
            expect(page.get_by_text("浏览器空间不足", exact=False)).to_be_in_viewport()
            assert page.evaluate("""!Object.keys(localStorage).some(
                k=>k.startsWith('otgs.v1:') || k.startsWith('otgs.pending.v1:') ||
                    k.startsWith('otgs.restore.v1:') || k==='otgs.personal.v1')""")
            start()
            expect(page.get_by_text("已恢复 2 份草稿", exact=False)).to_be_in_viewport()
            page.reload()
            choose()
            expect(button("恢复为副本")).to_be_disabled()
            page.get_by_text("最近已恢复过这份备份", exact=True).scroll_into_view_if_needed()
            shot("duplicate")
            page.get_by_role("checkbox", name="已核对，另建一批副本").check()
            expect(button("恢复为副本")).to_be_enabled()
            with page.expect_download() as dl:
                button("导出整库备份").click()
            restored = json.loads(dl.value.path().read_bytes())
            assert len(restored["rows"]) == 2
            assert len(restored["personal"]["library"]) == 1
            assert all(len(r["history"]) == 1 for r in restored["rows"])
        else:
            start()
            expect(page.get_by_text("请勿重复导入", exact=False)).to_be_in_viewport()
            shot("interrupted")
            stage = page.evaluate("Object.fromEntries(Object.entries(sessionStorage))")
            assert len(json.loads(stage["staged"])) == 2
            assert len(json.loads(stage["library"])) == 1
            page.reload()
            choose()
            button("核对并继续恢复").click()
            expect(page.get_by_text("已找到之前写入的草稿", exact=False)).to_be_in_viewport()
            shot("replayed")
            saved = page.evaluate("Object.fromEntries(Object.entries(sessionStorage))")
            assert saved["writes"] == "1" and saved["committed"] == stage["staged"]
            assert "staged" not in saved and saved["library"] == stage["library"]
            for raw in json.loads(saved["committed"]):
                doc = json.loads(raw)
                k = "versions" + doc["id"]
                assert saved[k] == stage[k]
                version = json.loads(saved[k])
                assert len(version) == 1 and json.loads(version[0]["data"])["id"] == doc["id"]
        assert not errors, errors
        print(tag, "restore, history, library and duplicate checks passed", flush=True)
    except Exception:
        page.screenshot(path=OUT / f"restore-{tag}-failure.png")
        print(errors, page.locator("dialog[open]").all_inner_texts(), flush=True)
        raise
    finally:
        page.close()


if __name__ == "__main__":
    with sync_playwright() as pw:
        browser = pw.chromium.launch(channel="msedge", headless=True)
        for portable in (True, False):
            exercise(browser, portable)
        browser.close()
