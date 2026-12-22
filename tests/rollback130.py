"""After node tests/rollback130.mjs, run with a current HTML followed by archived HTML files.
Default paths are the local releases. Only a private profile and a temporary HTML copy are edited.
"""
from pathlib import Path
from tempfile import TemporaryDirectory
import json
import sys
from playwright.sync_api import sync_playwright, expect

ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / "output" / "rollback130"
CURRENT = Path(sys.argv[1]) if len(sys.argv) > 1 else ROOT / "portable" / "index.html"
OLDER = [Path(p) for p in sys.argv[2:]] or [
    ROOT / "output" / f"release{x}" / "Studio-Portable.html" for x in ("-rc1", "115", "121")
]
fixture = json.loads((OUT / "duplex.json").read_bytes())
doc = fixture["rows"][1]["doc"]
doc["tool"] = 8
library = fixture["personal"]["library"]
key = "otgs.v1:" + doc["id"]
seed = {key: json.dumps(doc, ensure_ascii=False), "otgs.personal.v1": json.dumps(library, ensure_ascii=False)}


def verify(d, title):
    assert d["id"] == doc["id"] and d["rules"] == doc["rules"]
    assert d["media"] == doc["media"] and d["press"] == doc["press"]
    assert d["made"] == doc["made"]
    assert d["items"] == [dict(doc["items"][0], title=title)]


def exercise(browser, old, path):
    previous = old.read_bytes()
    current = CURRENT.read_bytes()
    assert previous != current, "Choose two different builds"
    page = browser.new_page(offline=True, viewport={"width": 1366, "height": 812})
    errors = []
    page.on("pageerror", lambda e: errors.append(str(e)))
    page.set_default_timeout(20000)

    def launch(html):
        page.goto("about:blank")
        path.write_bytes(html)
        assert page.goto(path.as_uri()).body() == html, "Unexpected cached HTML"
        page.locator(".resumeDraft").first.click()
        return page.get_by_label("配件名称", exact=True)

    def edit(field, name):
        field.fill(name)
        field.press("Tab")  # RC1 commits cell edits on change
        page.wait_for_function(
            "([key,name])=>JSON.parse(localStorage.getItem(key))?.items[0].title===name",
            arg=[key, name])
        stored = page.evaluate("key=>JSON.parse(localStorage.getItem(key))", key)
        verify(stored, name)
        assert page.evaluate("()=>JSON.parse(localStorage.getItem('otgs.personal.v1'))") == library
        with page.expect_download() as got:
            page.get_by_role("button", name="导出 JSON", exact=True).click()
        verify(json.loads(got.value.path().read_bytes()), name)

    try:
        path.write_bytes(current)
        page.goto(path.as_uri())
        page.locator(".tasks button").first.wait_for()
        page.evaluate("rows=>Object.entries(rows).forEach(([k,v])=>localStorage.setItem(k,v))", seed)
        field = launch(current)
        expect(field).to_have_value("风雪")
        edit(field, "风雪·本地版")
        field = launch(previous)
        expect(field).to_have_value("风雪·本地版")
        edit(field, "雪崩·旧版修改")
        field = launch(current)
        expect(field).to_have_value("雪崩·旧版修改")
        edit(field, "雪崩·当前版")
        assert not errors, errors
        print(old.parent.name, "offline downgrade and return, local save + JSON round trip passed", flush=True)
    except Exception:
        page.screenshot(path=OUT / "rollback-failure.png")
        print(old.parent.name, errors, flush=True)
        raise
    finally:
        page.close()


if __name__ == "__main__":
    with sync_playwright() as pw, TemporaryDirectory(dir=OUT) as folder:
        browser = pw.chromium.launch(channel="msedge", headless=True)
        for i, file in enumerate(OLDER):
            exercise(browser, file, Path(folder) / f"studio-{i}.html")
        browser.close()
