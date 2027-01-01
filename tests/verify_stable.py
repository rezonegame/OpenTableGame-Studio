"""Check GitHub's public downloads. Launch the native app only on a fresh hosted runner."""
import hashlib
import json
import os
from pathlib import Path
import socket
import subprocess
import tempfile
import time
import urllib.request

from cryptography.hazmat.primitives.asymmetric.ed25519 import Ed25519PublicKey
from playwright.sync_api import expect, sync_playwright

ROOT = Path(__file__).resolve().parents[1]
EXE = "Studio-Windows-x64.exe"
HTML = "Studio-Portable.html"
SIGNED = "windows-x86_64.signed"
OFFLINE = "windows-x86_64.otgs"


def verify(folder, build):
    release = json.loads((folder / "latest.json").read_text(encoding="utf-8-sig"))
    version = json.loads((ROOT / ".github/release/distribution.json").read_bytes())["version"]
    assert release["tag_name"] == "studio-stable" and not release["draft"] and not release["prerelease"]
    assert release["name"] == f"OpenTableGame Studio {version} · build {build}"
    assets = {a["name"]: a for a in release["assets"]}
    for name in (EXE, HTML, SIGNED, OFFLINE):
        data = (folder / name).read_bytes()
        digest = hashlib.sha256(data).hexdigest()
        assert len(data) == assets[name]["size"] > 0 and assets[name]["digest"] == "sha256:" + digest, name
        if name in (EXE, HTML):
            assert assets[name]["browser_download_url"] in release["body"]
        print(name, len(data), digest, flush=True)
    signed = (folder / SIGNED).read_bytes()
    key = bytes.fromhex((ROOT / "src-tauri/update.pub").read_text().strip())
    Ed25519PublicKey.from_public_bytes(key).verify(bytes.fromhex(signed[:128].decode()), signed[128:])
    meta = json.loads(signed[128:])
    assert meta["version"] == version and meta["build"] == build and meta["schema"] == 1
    assert meta["target"] == "windows-x86_64" and meta["channel"] == "stable"
    exe = (folder / EXE).read_bytes()
    assert len(exe) == meta["size"] and hashlib.sha256(exe).hexdigest() == meta["sha256"]
    assert (folder / OFFLINE).read_bytes() == signed + b"\n" + exe
    print("Stable release, update signature and offline update payload verified", flush=True)
    return version


def exercise(page, version, build, native):
    page.set_default_timeout(30000)
    errors = []
    page.on("pageerror", lambda error: errors.append(str(error)))
    page.locator(".launchpad .startCanvas").wait_for()
    expect(page.locator("header .status")).to_contain_text("本机" if native else "浏览器")
    page.locator(".launch-update" if native else ".portable-update").click()
    dialog = page.locator("dialog[open]")
    expected = f"{version} · stable #{build}" if native else f"单文件便携版 {version} · 检查正式版 #{build}"
    expect(dialog).to_contain_text(expected, timeout=15000)
    page.keyboard.press("Escape")
    page.locator("header .quick").click()
    expect(page.locator(".directory .toolAction")).to_have_count(12)
    page.keyboard.press("Escape")

    def press(label):
        page.get_by_role("button", name=label, exact=True).click()

    press("写下新想法")
    page.get_by_label("便签标题", exact=True).fill("雪原补给")
    page.get_by_label("便签正文", exact=True).fill("每位玩家获得两份粮食。")
    page.keyboard.press("Control+Enter")
    if page.locator(".objectTools").count():
        page.locator(".objectTools").get_by_text("展开",exact=True).click()
    else:
        page.locator(".floating").get_by_text("转为卡牌", exact=True).click()
    if page.locator(".sideTabs").is_visible():
        page.locator(".sideTabs button").last.click()
    page.locator("dialog.transfer[open]").get_by_label("成果名称").fill("补给站")
    press("生成卡牌" if page.locator("dialog.transfer.deep").count() else "确认写入")
    card = page.locator(".playing").filter(has_text="补给站")
    expect(card).to_contain_text("两份粮食")
    def reveal_tools():
        toggle=page.get_by_role("button",name="工作台工具",exact=True)
        if toggle.is_visible() and toggle.get_attribute("aria-expanded")=="false":
            toggle.click()
    reveal_tools()
    press("工作台主题")
    press("星轨剧场")
    press("应用主题")
    expect(page.locator("html")).to_have_attribute("data-theme", "g")
    page.locator('.status[data-state="已自动保存"]').wait_for()
    page.reload()
    page.locator(".openLast").click()
    expect(card).to_contain_text("两份粮食", timeout=15000)
    expect(page.locator("html")).to_have_attribute("data-theme", "g")
    def retest():
        reveal_tools()
        page.locator("header .quick").click()
        page.get_by_label("搜索命令或草稿").fill("/复测")
        page.locator(".cmd").filter(has_text="安排复测").first.click()
        return page.locator("dialog.retest")
    plan = retest()
    plan.get_by_label("要验证的问题").fill("雪原补给是否充足")
    plan.get_by_label("只改一项").fill("减少一份粮食")
    plan.get_by_label("现场观察指标").fill("记录每轮余粮")
    plan.get_by_text("预览计划",exact=True).click()
    plan.get_by_text("确认保存计划",exact=True).click()
    expect(plan).to_contain_text("已保存计划")
    plan.get_by_text("关闭",exact=True).click()
    page.locator('.status[data-state="已自动保存"]').wait_for()
    page.reload()
    page.locator(".openLast").click()
    expect(card).to_contain_text("两份粮食",timeout=15000)
    plan = retest()
    plan.get_by_label("本地计划").select_option(index=1)
    expect(plan.get_by_label("只改一项")).to_have_value("减少一份粮食")
    plan.get_by_text("关闭",exact=True).click()
    for command, selector in [("设计议题","dialog.topic"),("候选方案","dialog.proposals"),("组合本地技能","dialog.flowPanel")]:
        page.locator("header .quick").click()
        page.get_by_label("搜索命令或草稿").fill("/"+command)
        page.locator(".cmd").filter(has_text=command).first.click()
        panel=page.locator(selector+"[open]")
        expect(panel).to_be_visible()
        if command=="组合本地技能":
            panel.get_by_text("运行检查",exact=True).click()
            expect(panel.locator("pre")).to_contain_text("反向教学")
        panel.get_by_text("关闭",exact=True).click()
    assert not errors, errors
    print("Windows" if native else "Portable", expected,
          "startup, 12 tools, note to card, theme, retest plan, topics, proposals, local skills, save and reload passed", flush=True)


def test_native(pw, folder, version, build):
    # WebView2 profile isolation alone does not isolate Tauri's on-disk drafts.
    if os.environ.get("HOST_TYPE") != "github-hosted" or os.environ.get("RUNNER_OS") != "Windows":
        raise RuntimeError("Requires a fresh GitHub-hosted Windows runner")
    with socket.socket() as sock:
        sock.bind(("127.0.0.1", 0))
        port = sock.getsockname()[1]
    with tempfile.TemporaryDirectory(dir=os.environ["LOCALAPPDATA"], ignore_cleanup_errors=True) as profile:
        accessibility = os.environ.get("CHECK_ACCESSIBILITY") == "true"
        arguments = "--force-renderer-accessibility" if accessibility else (
            f"--remote-debugging-port={port} --remote-debugging-address=127.0.0.1 "
            "--disable-background-networking --disable-backgrounding-occluded-windows "
            "--disable-renderer-backgrounding --disable-background-timer-throttling --disable-gpu"
        )
        env = dict(os.environ, WEBVIEW2_USER_DATA_FOLDER=profile, WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS=arguments)
        startup = subprocess.STARTUPINFO()
        startup.dwFlags |= subprocess.STARTF_USESHOWWINDOW
        startup.wShowWindow = subprocess.SW_HIDE
        proc = subprocess.Popen([str(folder / EXE)], env=env, startupinfo=startup,
                                creationflags=subprocess.CREATE_NO_WINDOW)
        try:
            if accessibility:
                # Check the actual window through Windows UI Automation without a debugging port.
                result = subprocess.run(
                    ["powershell.exe", "-NoProfile", "-NonInteractive", "-File",
                     str(ROOT / "tests/verify_window.ps1"), str(proc.pid), version, str(build)],
                    stdout=subprocess.PIPE, stderr=subprocess.STDOUT, encoding="utf-8",
                    errors="replace", timeout=90, creationflags=subprocess.CREATE_NO_WINDOW)
                print(result.stdout, flush=True)
                result.check_returncode()
                return
            url = f"http://127.0.0.1:{port}"
            print(f"Started Studio PID {proc.pid}, waiting for WebView2 on {url}", flush=True)
            local = urllib.request.build_opener(urllib.request.ProxyHandler({}))
            deadline = time.monotonic() + 45
            last = ""
            while time.monotonic() < deadline:
                if proc.poll() is not None:
                    raise RuntimeError(f"Studio exited with {proc.returncode}")
                try:
                    with local.open(url + "/json/list", timeout=1) as response:
                        targets = json.load(response)
                    if targets:
                        print("WebView2 targets", [(t.get("type"), t.get("url")) for t in targets], flush=True)
                        break
                except (OSError, ValueError) as exc:
                    last = str(exc)
                time.sleep(0.25)
            else:
                print("Runtime profile created:", bool(list(Path(profile).iterdir())), flush=True)
                subprocess.run(["pwsh", "-NoProfile", "-Command",
                    "Get-Process Studio-Windows-x64,msedgewebview2 -ErrorAction SilentlyContinue | "
                    "Select-Object Id,ProcessName,MainWindowTitle,Path,Responding | Format-List; "
                    "Get-CimInstance Win32_Process -Filter \"Name='msedgewebview2.exe'\" | "
                    "ForEach-Object { $_.CommandLine -split ' ' | Where-Object { $_ -match '^--remote-debugging-' } }; "
                    "Get-WinEvent -FilterHashtable @{LogName='Application';Level=2;StartTime=(Get-Date).AddMinutes(-3)} "
                    "-ErrorAction SilentlyContinue | Where-Object Message -Match 'Studio-Windows|msedgewebview2' | "
                    "Select-Object -First 3 -ExpandProperty Message"], timeout=12)
                raise TimeoutError(f"Studio WebView2 not reachable: {last}")
            browser = pw.chromium.connect_over_cdp(url, timeout=20000)
            print("WebView2 connected", flush=True)
            page = browser.contexts[0].pages[0]
            exercise(page, version, build, True)
        finally:
            proc.terminate()
            proc.wait(timeout=15)


def test_portable(pw, folder, version, build):
    browser = pw.chromium.launch(channel="msedge", headless=True)
    page = browser.new_page(offline=True, viewport={"width": 1280, "height": 812})
    page.goto((folder / HTML).as_uri())
    exercise(page, version, build, False)
    browser.close()


if __name__ == "__main__":
    folder = ROOT / "output/accepted"
    build = int(os.environ["EXPECTED_BUILD"])
    version = verify(folder, build)
    with sync_playwright() as pw:
        test_portable(pw, folder, version, build)
        test_native(pw, folder, version, build)
