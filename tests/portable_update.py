"""Browser-only updates. Serve mock GitHub responses without sending requests."""
from pathlib import Path
from playwright.sync_api import sync_playwright, expect
import json

root = Path(__file__).resolve().parents[1]
out = root / "output/0.6.2"
out.mkdir(parents=True, exist_ok=True)
url = (root / "portable/index.html").as_uri()
api = "https://api.github.com/repos/rezonegame/OpenTableGame-Studio/releases/tags/studio-stable"
download = "https://github.com/rezonegame/OpenTableGame-Studio/releases/download/studio-stable/Studio-Portable.html"

with sync_playwright() as pw:
    browser = pw.chromium.launch(channel="msedge", headless=True)
    p = browser.new_page(viewport={"width": 1024, "height": 768})
    p.set_default_timeout(10000)
    calls, errors = [], []
    p.on("pageerror", lambda e: errors.append(str(e)))
    available = True
    def route(r):
        calls.append(r.request.url)
        if not available or r.request.url != api:
            r.abort()
            return
        r.fulfill(json=dict(tag_name="studio-stable",draft=False,
            name="OpenTableGame Studio stable · build 999999",
            body="## 更新说明\n\n99.0.0 · 验证版本",
            assets=[dict(name="Studio-Portable.html",size=980000,browser_download_url=download)]),
            headers={"access-control-allow-origin":"*"})
    p.route("https://**/*",route)
    def hit(name):p.get_by_role("button",name=name,exact=True).click()
    p.goto(url)
    hit("示例 · 雾海灯塔")
    hit("OpenTableGame Studio")
    hit("版本与更新")
    assert not calls
    check=p.get_by_role("checkbox",name="启动时自动检查更新")
    assert not check.is_checked()
    hit("检查更新")
    link=p.get_by_role("link",name="下载新版 HTML")
    expect(link).to_have_attribute("href",download)
    assert calls==[api]
    p.screenshot(path=out/"portable-update.png")
    with p.expect_download() as d:
        hit("导出全部草稿")
    backup=out/"backup.otgs.json"
    d.value.save_as(backup)
    data=json.loads(backup.read_text("utf8"))
    assert data["format"]=="otgs.project/1" and data["docs"][0]["title"]=="雾海灯塔"
    check.check()
    p.reload()
    hit("有新版本")
    assert calls==[api,api]
    check.uncheck()
    available=False
    hit("检查更新")
    expect(p.get_by_text("暂时无法连接 GitHub",exact=False)).to_be_visible()
    expect(link).to_have_count(0)
    p.reload()
    hit("版本与更新")
    assert calls==[api]*3
    assert not errors,errors
    p=browser.new_page(offline=True)
    p.goto(url)
    hit("项目与素材")
    p.locator('dialog[open] input[type=file]').first.set_input_files(backup)
    expect(p.locator("dialog[open]").get_by_text("雾海灯塔",exact=False).first).to_be_visible()
    print("PASS portable update, opt-in, failure and offline restore")
    browser.close()
