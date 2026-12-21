"""Run after node scripts/preview.mjs web. Never opens a real browser profile."""
from pathlib import Path
from playwright.sync_api import sync_playwright, expect

preview = Path(__file__).resolve().parents[1] / "output/1.1-preview/Studio-1.1-preview.html"
with sync_playwright() as pw:
    browser = pw.chromium.launch(channel="msedge", headless=True)
    page = browser.new_page(offline=True)
    network, errors = [], []
    page.on("request", lambda request: network.append(request.url)
            if request.url.startswith(("https:", "http:")) else None)
    page.on("pageerror", lambda error: errors.append(str(error)))
    page.add_init_script("""
      // Simulate an engine in which file: pages share one storage origin.
      if (!localStorage.getItem("otgs.v1:sentinel")) {
        localStorage.setItem("otgs.v1:sentinel", "production");
        localStorage.setItem("studio.stock", "production");
        localStorage.setItem("otgs.space", "production");
        localStorage.setItem("otgs.ai.enabled", "1");
        localStorage.setItem("studio.portable.auto.nightly", "yes");
      }
      window.violations = [];
      for (const method of ["getItem", "setItem", "removeItem"]) {
        const original = Storage.prototype[method];
        Storage.prototype[method] = function(key, ...args) {
          if (!key.startsWith("otgs.preview.1.1.0-dev.1:"))
            window.violations.push(method + " " + key);
          return original.call(this, key, ...args);
        };
      }
    """)
    page.goto(preview.as_uri())
    page.get_by_text("写规则", exact=True).first.click()
    page.wait_for_function("""Object.keys(localStorage)
      .some(key => key.startsWith("otgs.preview.1.1.0-dev.1:otgs.v1:"))""")
    assert page.evaluate("violations") == []
    page.reload()
    expect(page.get_by_text("继续编辑", exact=False).first).to_be_visible(timeout=15000)
    assert page.evaluate("violations") == []
    assert page.evaluate("localStorage.getItem('otgs.v1:sentinel')") == "production"
    assert not network, network
    assert not errors, errors
    browser.close()
