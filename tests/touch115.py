"""Real pointer streams in a disposable, touch-capable Edge context.

Run after npm run portable. Pass a local Vite port to test the source tree.
"""
from pathlib import Path
import sys
from playwright.sync_api import sync_playwright


def run(page):
    errors = []
    page.on("pageerror", lambda exc: errors.append(str(exc)))
    page.on("dialog", lambda d: d.accept())
    page.set_default_timeout(12000)
    if len(sys.argv) == 2:
        page.goto(f"http://127.0.0.1:{int(sys.argv[1])}/", timeout=90000)
    else:
        page.context.set_offline(True)
        page.goto((Path(__file__).resolve().parents[1] / "portable/index.html").as_uri())
    cdp = page.context.new_cdp_session(page)

    def touch(kind, *points):
        cdp.send("Input.dispatchTouchEvent", {
            "type": "touch" + kind,
            "touchPoints": [dict(x=x, y=y, id=i + 1) for i, (x, y) in enumerate(points)]
        })

    def button(name):
        return page.get_by_role("button", name=name, exact=True).first

    def go(name):
        page.keyboard.press("Control+k")
        page.locator("dialog[open] .directory").get_by_text(name, exact=True).first.tap()

    def center(node):
        node.scroll_into_view_if_needed()
        box = node.bounding_box()
        return box["x"] + box["width"] / 2, box["y"] + box["height"] / 2

    def position(node):
        return node.evaluate("el => [el.style.left, el.style.top, el.style.transform]")

    def check_drag(node, staged=False):
        before = position(node)
        x, y = center(node)
        touch("Start", (x, y))
        touch("Move", (x + 3, y + 2))
        touch("End")
        assert position(node) == before
        page.keyboard.press("Escape")
        for interruption in ["Cancel", "blur", "capture", "End"]:
            page.evaluate("""document.addEventListener('pointerdown', e => {
                window.contact = e.pointerId
            }, {once:true,capture:true})""")
            touch("Start", (x, y))
            touch("Move", (x + 35, y + 25))
            during = position(node)
            assert during != before, (interruption, before, during)
            if staged:
                assert during[:2] == before[:2] and during[2]
            if interruption == "blur":
                page.evaluate("window.dispatchEvent(new Event('blur'))")
            elif interruption == "capture":
                page.evaluate("""document.querySelector('.plane, .felt .selected, .board button')
                                 .releasePointerCapture(window.contact)""")
                touch("Move", (x + 40, y + 29))
            touch("Cancel" if interruption == "Cancel" else "End")
            after = position(node)
            assert (after != before) == (interruption == "End"), (interruption, before, after)
            assert not after[2]

    page.locator(".tasks button").first.tap()
    page.get_by_label("便签标题", exact=True).fill("雪原补给")
    page.keyboard.press("Control+Enter")
    memo = page.locator(".memo").first
    x, y = center(memo)
    before = position(memo)
    touch("Start", (x - 40, y))
    touch("Start", (x - 40, y), (x + 40, y))
    touch("Move", (x - 60, y), (x + 60, y))
    touch("End")
    assert position(memo) == before
    assert "150%" in page.locator("[data-studio='定位选中对象']").inner_text()
    button("全览").tap()
    check_drag(memo)
    print("Board pinch, tap, interruption and commit OK", flush=True)

    go("虚拟桌面")
    button("按人数铺设").tap()
    check_drag(page.locator(".felt button").first, staged=True)
    print("Tabletop preview and commit OK", flush=True)

    go("板块与版图")
    button("＋ 新建板块").tap()
    cell = button("格位 1")
    cell.tap()
    assert cell.locator("img").count() == 1
    button("擦除模式").tap()
    touch("Start", center(cell))
    page.wait_for_timeout(750)
    touch("End")
    assert cell.locator("img").count() == 1
    cell.tap()
    assert cell.locator("img").count() == 0
    button("返回放置").tap()
    cell.press("Space")
    assert cell.locator("img").count() == 1
    cell.click(button="right")
    assert cell.locator("img").count() == 0
    for cancel in [True, False]:
        page.mouse.move(*center(cell))
        page.mouse.down()
        page.mouse.move(*center(button("格位 3")), steps=12)
        assert page.locator(".map img").count() == 3
        if cancel:
            page.evaluate("window.dispatchEvent(new Event('blur'))")
        page.mouse.up()
        assert page.locator(".map img").count() == (0 if cancel else 3)
    print("Grid tap, long press, keyboard, right click and brush cancellation OK", flush=True)

    button("自由版图与配件").tap()
    button("＋ 玩家面板").tap()
    button("放到版图").tap()
    check_drag(page.locator(".board button").first)
    print("Free board cancellation and commit OK", flush=True)
    assert not errors, errors


if __name__ == "__main__":
    with sync_playwright() as pw:
        browser = pw.chromium.launch(channel="msedge", headless=True)
        run(browser.new_page(viewport={"width": 768, "height": 960}, has_touch=True))
        browser.close()
