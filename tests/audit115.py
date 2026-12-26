"""Run with python -X utf8 tests/audit115.py after both release builds."""
import argparse
import json
import re
from pathlib import Path
from statistics import median
from urllib.parse import urlsplit

from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parents[1]
TOOLS = [
    ("机制编排", ".seq"), ("灵感画板", ".plane .memo"),
    ("设计方法", "[data-studio='头脑风暴']"), ("规则书", "textarea.rules"),
    ("开局配置", ".opening"), ("卡牌设计", ".playing"),
    ("批量设计", ".batchGrid"), ("板块与版图", ".partStrip"),
    ("制作清单", "#kitCards"), ("设计实验室", "#labAnalysis"),
    ("虚拟桌面", ".toolbar"), ("试玩记录", ".playSession"),
]

# Report only first-viewport controls, avoiding hidden tabs and off-screen scroll content.
# A small target is a design review flag, not an accessibility conformance verdict.
MEASURE = r"""limit => {
    const small = [], clipped = [], blocked = [];
    let controls = 0;
    const path = e => e.localName + [...e.classList].map(c => '.'+c).join('');
    const q = 'button:not(:disabled),input:enabled,textarea:enabled,select:enabled,summary';
    for (const e of document.querySelectorAll(q)) {
        if (!e.checkVisibility({opacityProperty:true,visibilityProperty:true})) continue;
        const box = e.getBoundingClientRect();
        if (!box.width || !box.height) continue;
        const x = box.x+box.width/2, y = box.y+box.height/2;
        if (x < 0 || x >= innerWidth || y < 0 || y >= innerHeight) continue;
        let excluded = false;
        for (let p=e.parentElement; p; p=p.parentElement) {
            const c = getComputedStyle(p), r = p.getBoundingClientRect();
            if ((c.overflowX!=='visible' && (x<r.left || x>=r.right)) ||
                (c.overflowY!=='visible' && (y<r.top || y>=r.bottom))) {
                excluded = true;
                break;
            }
        }
        if (excluded) continue;
        const text = e.ariaLabel || e.title || e.innerText.trim().slice(0,16) || e.type;
        const label = path(e.parentElement)+' > '+path(e)+' '+text;
        // Some fractional centres at the lower edge round outside the viewport.
        const hit = document.elementFromPoint(Math.floor(x), Math.floor(y));
        if (!e.contains(hit) && !Array.from(e.labels || []).some(l => l.contains(hit))) {
            blocked.push(label+' under '+(hit ? path(hit.parentElement)+' > '+path(hit):'?'));
            continue;
        }
        controls++;
        if (box.left < -1 || box.right > innerWidth+1) clipped.push(label);
        if (Math.min(box.width,box.height)<limit &&
            !Array.from(e.labels || []).some(l => l.offsetWidth>=limit && l.offsetHeight>=limit))
            small.push(label+' '+Math.round(box.width)+'x'+Math.round(box.height));
    }
    const overflow = ['html','.docTabs','.workspace','main'].filter(selector => {
        const el = document.querySelector(selector);
        return el && el.scrollWidth > el.clientWidth+1;
    });
    return {controls,small,clipped,blocked,overflow};
}"""

# Time click dispatch to the frame after the requested component/mode becomes visible.
# Excludes pointer travel, menu opening, Playwright polling and screenshot overhead.
TIME = """(el,selector) => el.addEventListener('click', () => {
    const start = performance.now();
    window.auditMs = new Promise(resolve => {
        function check() {
            if (document.querySelector(selector)) {
                requestAnimationFrame(() => resolve(Math.round(performance.now()-start)));
            } else requestAnimationFrame(check);
        }
        requestAnimationFrame(check);
    });
}, {once:true, capture:true})"""


def run(browser, portable, width, out, shots):
    touch = width < 900
    tag = ("portable" if portable else "desktop") + str(width)
    page = browser.new_page(viewport={"width": width, "height": 812}, has_touch=touch)
    page.set_default_timeout(6000)
    errors, records = [], []
    page.on("pageerror", lambda exc: errors.append(str(exc)))

    def serve(route):
        url = urlsplit(route.request.url)
        if not portable and url.netloc == "localhost":
            asset = (ROOT / "dist" / url.path.lstrip("/")).resolve()
            assert ROOT / "dist" in asset.parents
            route.fulfill(path=asset)
        elif url.scheme in ("file", "data", "blob"):
            route.continue_()
        else:
            errors.append(route.request.url)
            route.abort()

    def button(name):
        return page.get_by_role("button", name=name, exact=True)

    def hit(target, selector=None):
        if selector:
            target.evaluate(TIME, selector)
        target.tap() if touch else target.click()
        if selector:
            page.locator(selector).first.wait_for()
            return page.evaluate("window.auditMs")

    def contrast(selector):
        # Sample actual opaque CSS colour pairs only. No assertion about
        # composited imagery, the whole theme or colour-vision compliance.
        ratios = page.locator(selector).evaluate_all("""els => {
            function luminance(css) {
                const channels = css.match(/[0-9.]+/g).map(Number);
                if (channels.length !== 3) throw Error('Expected opaque sRGB: '+css);
                const [r,g,b] = channels.map(v => (v/=255) <= 0.04045 ? v/12.92 : ((v+0.055)/1.055)**2.4);
                return .2126*r + .7152*g + .0722*b;
            }
            return els.map(el => {
                const s = getComputedStyle(el);
                const fg = luminance(s.color), bg = luminance(s.backgroundColor);
                return (Math.max(fg,bg)+.05)/(Math.min(fg,bg)+.05);
            });
        }""")
        assert ratios and min(ratios) >= 4.5, (selector,ratios)
        return min(ratios)

    def snapshot(name, minimal, elapsed):
        mode = "minimal" if minimal else "standard"
        if name == "灵感画板":
            board, dock = [page.locator(q).bounding_box() for q in (".plane",".floating")]
            assert board["y"] + board["height"] <= dock["y"] + 1
        assert page.locator("nav [aria-current]").get_attribute("aria-label") == name
        assert page.locator("header .name").input_value() == "雪线远征 · 验收"
        assert not page.locator("dialog[open]").count()
        result = page.evaluate(MEASURE, 44 if touch else 24)
        event = "enter-minimal" if minimal else "open-sample" if name == TOOLS[0][0] else "switch"
        records.append(dict(tool=name, mode=mode, event=event, ms=elapsed, **result))
        if page.locator(".trialSteps").count():
            assert page.locator(".trialSteps button").evaluate_all("""buttons => buttons.every(b => {
                const r = document.createRange();
                r.selectNodeContents(b);
                return r.getClientRects().length === 1;
            })"""), (name, "split trial label")
        if shots:
            page.screenshot(path=out / f"{tag}-{len(records):02}-{name}-{mode}.png")

    def toggle(minimal):
        if touch:
            hit(button("更多"))
        action = button("切换极简模式" if minimal else "切换标准模式")
        return hit(action, ".workspace[data-focus]" if minimal else ".workspace:not([data-focus])")

    name = "启动台"
    try:
        page.route("**/*", serve)
        page.context.set_offline(portable)
        page.goto((ROOT / "portable/index.html").as_uri() if portable else "http://localhost/index.html")
        page.locator(".splash:not(.loading)").wait_for()
        palette = [contrast(".tasks i[data-tone]")]
        assert page.locator(".support > button").evaluate_all("""buttons => buttons.length === 5 &&
            buttons.some(b => b.textContent.trim() === '游戏家族') &&
            buttons.every(b => b.offsetHeight >= 44 &&
                getComputedStyle(b).borderColor === getComputedStyle(buttons[0]).borderColor)""")
        for i, (name, selector) in enumerate(TOOLS):
            if not i:
                elapsed = hit(button("示例 · 雪线远征"), selector)
                page.locator("header .name").fill("雪线远征 · 验收")
            else:
                hit(button("切换组件"))
                if i == 1:
                    assert page.locator(".directory .toolAction").count() == 12
                    palette.append(contrast(".directory .toolAction .glyph"))
                entry = page.locator("dialog[open] .directory").get_by_text(name, exact=True)
                elapsed = hit(entry.first, selector)
            field = None
            if name == "规则书":
                field = page.locator("textarea.rules").first
                field.fill(field.input_value()+"\n补给不足时返回营地。")
            elif name == "卡牌设计":
                hit(button("快速编辑"))
                field = page.get_by_label("快速编辑卡名", exact=True)
                field.fill("背风山脊")
            elif name == "试玩记录":
                field = page.get_by_label("试玩笔记", exact=True)
                field.fill("第三轮没有补给。")
            value = field.input_value() if field else None
            if i == 0:
                palette.append(contrast("header .primary"))
                if not touch:
                    palette.append(contrast("nav [aria-current]"))
            snapshot(name, False, elapsed)
            snapshot(name, True, toggle(True))
            if field:
                assert field.input_value() == value
            toggle(False)
            if field:
                assert field.input_value() == value
        # From minimal mode, the rail control must bring back visible tools.
        toggle(True)
        hit(button("收放导航"))
        page.locator("nav [aria-current]").wait_for()
        if touch:
            page.keyboard.press("Escape")
            assert page.locator(".railToggle:focus").count() == 1
            hit(button("显示属性"))
            page.locator("#studio-inspector .closeProps").tap()
            assert page.locator(".inspectorToggle:focus").count() == 1
        else:
            assert not page.locator(".workspace[data-focus]").count()
        assert not errors, errors
        print(tag, "minimum contrast in sampled pairs", round(min(palette),2), flush=True)
        for mode in ["standard", "minimal"]:
            rows = [r for r in records if r["mode"] == mode]
            times = [r["ms"] for r in rows if r["event"] != "open-sample"]
            print(tag, mode, len(rows), "median ms", median(times), "targets", sum(r["controls"] for r in rows),
                  {k: sum(len(r[k]) for r in rows) for k in ["small","clipped","blocked","overflow"]}, flush=True)
        return records
    except Exception:
        print(tag, name, errors, page.locator("body").inner_text()[:400])
        page.screenshot(path=out / f"{tag}-failure.png")
        raise
    finally:
        (out / f"{tag}.json").write_text(json.dumps(records, ensure_ascii=False, indent=2), encoding="utf8")
        page.close()


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--shots", action="store_true")
    parser.add_argument("--label", default="current")
    parser.add_argument("--cross", action="store_true", help="also test the desktop UI at 360 and portable at 1366")
    parser.add_argument("--strict-targets", action="store_true", help="fail on sub-44px touch or sub-24px mouse targets")
    args = parser.parse_args()
    if not re.fullmatch(r"[\w-]+", args.label):
        parser.error("Label must contain only letters, numbers, hyphens or underscores")
    out = ROOT / "output/playwright/audit115" / args.label
    out.mkdir(exist_ok=True, parents=True)
    with sync_playwright() as pw:
        browser = pw.chromium.launch(channel="msedge", headless=True)
        sizes = [(True, 360), (False, 1366)]
        if args.cross:
            sizes.extend([(True, 1366), (False, 360)])
        problems = []
        for portable, width in sizes:
            for row in run(browser, portable, width, out, args.shots):
                for issue in ["overflow", "clipped"] + (["small"] if args.strict_targets else []):
                    if row[issue]:
                        problems.append((portable, width, row["tool"], row["mode"], issue, row[issue]))
        browser.close()
        assert not problems, problems
