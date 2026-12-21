"""Smoke-test the isolated Windows build produced by scripts/preview.mjs."""
import json
import os
from pathlib import Path
import re
import socket
import subprocess
import tempfile
import time
import urllib.request
import uuid

from playwright.sync_api import expect, sync_playwright

root = Path(__file__).resolve().parents[1] / "output" / "1.1-preview"
program = root / "Studio-1.1-preview.exe"
identifier = "com.rezonegame.opentablegame.preview11"
directory = Path(os.environ["APPDATA"]) / identifier
folders = [directory / name for name in ("drafts", "draft-history")]
title = "1.1 隔离验证 " + str(uuid.uuid4())

# Refuse to launch RC1 even if someone copied it into the preview folder.
entry = re.search(r'assets/(index-[\w-]+\.js)', (root / "desktop/index.html").read_text("utf8"))
binary = program.read_bytes()
if not entry or not all(token.encode() in binary for token in (
    entry.group(1), identifier, "OpenTableGame Studio 1.1 Preview"
)):
    raise RuntimeError("Expected an isolated preview embedding the current desktop assets")
del binary
if directory.resolve() != directory.absolute() or any(folder.resolve() != folder.absolute() for folder in folders):
    raise RuntimeError("Refusing to run a draft test through a redirected preview directory")

before = {f for folder in folders for f in folder.glob("*.json")}


def fixtures():
    for file in folders[0].glob("*.json"):
        if file in before or file.resolve() != file.absolute():
            continue
        try:
            draft = json.loads(file.read_bytes())
        except (OSError, ValueError):
            continue
        if isinstance(draft, dict) and draft.get("title") == title and draft.get("id") == file.stem:
            yield file


with sync_playwright() as pw, tempfile.TemporaryDirectory(
    prefix="otgs-preview-webview-", ignore_cleanup_errors=True
) as profile:
    with socket.socket() as s:
        s.bind(("127.0.0.1", 0))
        port = s.getsockname()[1]
    env = dict(
        os.environ,
        WEBVIEW2_USER_DATA_FOLDER=profile,
        WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS=(
            f"--remote-debugging-port={port} --remote-debugging-address=127.0.0.1 "
            "--disable-background-networking"
        ),
    )
    hidden = subprocess.STARTUPINFO()
    hidden.dwFlags |= subprocess.STARTF_USESHOWWINDOW
    hidden.wShowWindow = subprocess.SW_HIDE
    proc = subprocess.Popen([str(program)], env=env, startupinfo=hidden,
                            creationflags=subprocess.CREATE_NO_WINDOW)
    try:
        url = f"http://127.0.0.1:{port}"
        for _ in range(240):
            if proc.poll() is not None:
                raise RuntimeError(("early exit", hex(proc.returncode)))
            try:
                with urllib.request.urlopen(url + "/json/list", timeout=1) as response:
                    if json.load(response):
                        break
            except (OSError, ValueError):
                pass
            time.sleep(.25)
        else:
            raise TimeoutError("WebView2 did not start")
        browser = pw.chromium.connect_over_cdp(url)
        page = browser.contexts[0].pages[0]
        page.set_default_timeout(20000)
        expect(page.locator(".previewTag")).to_contain_text("1.1", timeout=25000)
        expect(page.locator(".status").first).to_contain_text("本机")
        page.get_by_text("写规则", exact=True).first.click()
        page.get_by_label("文档名", exact=True).fill(title)
        expect(page.locator(".status").first).to_contain_text("已自动保存", timeout=20000)
        page.keyboard.press("Control+k")
        page.locator("dialog[open]").last.wait_for()
        page.keyboard.press("Escape")
        drafts = list(fixtures())
        assert len(drafts) == 1 and json.loads(drafts[0].read_bytes())["tool"] == 2
        page.reload()
        page.get_by_text("继续编辑", exact=False).first.click()
        expect(page.get_by_label("文档名", exact=True)).to_have_value(title, timeout=12000)
        print("Windows preview: isolated storage, save and resume passed")
    finally:
        if proc.poll() is None:
            proc.terminate()
        proc.wait(timeout=15)
        # Never remove an existing file or an unrelated draft from another instance.
        for file in fixtures():
            for fixture in [file, folders[1] / file.name]:
                if fixture not in before and fixture.resolve() == fixture.absolute():
                    fixture.unlink(missing_ok=True)
