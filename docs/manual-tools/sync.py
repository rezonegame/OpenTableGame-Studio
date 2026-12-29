"""Build and verify the published manual from its Markdown and local assets."""
import argparse
import base64
import json
from pathlib import Path
import re
import subprocess
from html import escape

from bs4 import BeautifulSoup
from markdown import markdown

ROOT = Path(__file__).resolve().parents[2]
GUIDE = "docs/manual/README.md"
VERSION = r"\d+\.\d+\.\d+(?:-(?:alpha|beta|rc)\.\d+)?"


def require(condition, message):
    if not condition:
        raise ValueError(message)


def read(path):
    return path.read_text(encoding="utf-8")


def review(text):
    return re.sub(VERSION, "", text).strip()


def check_previous(root, version, text, ref):
    def old(name):
        return subprocess.check_output(
            ["git", "show", f"{ref}:{name}"], cwd=root
        ).decode("utf-8").replace("\r\n", "\n")

    key = ".github/release/distribution.json"
    exists = subprocess.run(["git","cat-file","-e",f"{ref}:{key}"],cwd=root,stderr=subprocess.DEVNULL)
    released = json.loads(old(key if exists.returncode == 0 else "package.json"))["version"]
    if released != version:
        # The 4.1.0 tag predates the handbook. Use its first reviewed edition.
        if released == "4.1.0":
            revisions = subprocess.check_output([
                "git", "log", "--reverse", "--format=%H", "-S> **4.1.0 使用提示**",
                "HEAD", "--", GUIDE
            ], cwd=root).decode().splitlines()
            require(revisions, "找不到 4.1.0 首次核对记录，请获取完整提交历史。")
            ref = revisions[0]
        prior = old(GUIDE)
        require(review(prior) != review(text), "升级时不能只更换版本号，请更新实际操作说明。")
        note = next(line for line in text.splitlines() if line.startswith(f"> **{version} 使用提示**"))
        require(review(note) not in review(prior), "请针对本次升级重新核对并撰写使用提示。")


def render(root, text, version):
    folder = (root / GUIDE).parent
    body = BeautifulSoup(markdown(text, extensions=["tables"]), "html.parser")
    require(len(body.find_all("h1")) == 1 and body.h1.text == "OpenTableGame Studio 使用手册",
            "请保留手册主标题。")
    require(not body.select("script, iframe, link, style, object, embed, [srcset]"),
            "手册必须是独立的静态文档。")

    def data(name, mime):
        path = folder / name
        require(path.resolve().is_relative_to(folder.resolve()) and path.is_file(),
                f"请检查手册资源 {name}")
        raw = path.read_bytes()
        require(raw, f"空文件 {name}")
        if mime == "application/json":
            raw = raw.replace(b"\r\n", b"\n")
            json.loads(raw)
        return f"data:{mime};base64," + base64.b64encode(raw).decode("ascii")

    require(body.find("img") and body.select_one('a[href="winter.json"]'), "缺少截图或练习稿。")
    for im in body.find_all("img"):
        src = im.get("src", "")
        require(src.endswith(".png") and im.get("alt"), f"截图须为本地 PNG 并有说明 {src}")
        if src == "phone.png":
            im["class"] = "phone"
        im["src"] = data(src, "image/png")
        im["loading"] = "lazy"
    for table in body.find_all("table"):
        table.wrap(body.new_tag("div", attrs={"class": "wrap"}))
    body.h1.string = "OpenTableGame Studio"
    body.h1.append(body.new_tag("br"))
    body.h1.append("使用手册")
    chapters = {}
    for i, h in enumerate(body.find_all("h2"), 1):
        name = h.text.strip()
        require(re.fullmatch(r"[\w-]+", name) and name not in chapters, f"章节名无效或重复 {name}")
        h["id"] = name
        chapters[name] = f'<a href="#{name}"><span>{i:02}</span>{escape(name)}</a>'
    require(chapters, "手册没有章节。")
    for a in body.select("a[href]"):
        href = a["href"]
        if href.startswith("#"):
            require(href[1:] in chapters, f"目录链接失效 {href}")
        else:
            require(href.endswith(".json"), f"手册仅引用内部章节和本地 JSON 文件 {href}")
            a["download"] = Path(href).name
            a["href"] = data(href, "application/json")
    css = read(root / "docs/manual-tools/manual.css")
    return (
        '<!doctype html><html lang="zh-CN"><meta charset="utf-8">'
        '<meta name="viewport" content="width=device-width, initial-scale=1">'
        f'<title>OpenTableGame Studio {version} 使用手册</title><style>{css}</style>'
        f'<body id="top"><aside><b>STUDIO　/　{version}</b><nav>{"".join(chapters.values())}</nav>'
        f'<a href="#top">↑ 返回目录</a></aside><main>{body}</main></body></html>\n'
    )


def sync(root, write=False, previous=None):
    dist = root / ".github/release/distribution.json"
    version = json.loads(read(dist if dist.exists() else root / "package.json"))["version"]
    require(re.fullmatch(VERSION, version), "package.json 版本无效")
    text = read(root / GUIDE)
    require(len(text.splitlines()) >= 3 and text.splitlines()[2].startswith(f"适用版本 **{version}**"),
            f"请把 {GUIDE} 的适用版本更新为 {version}")
    require(re.search(rf"^> \*\*{re.escape(version)} 使用提示\*\* .{{10,}}$", text, re.M),
            f"请补充 {version} 使用提示，说明本次操作变化或回归核对结果。")
    if previous:
        check_previous(root, version, text, previous)

    home = root / "README.md"
    original = read(home)
    filename = f"Studio-Manual-{version}.html"
    updated = re.sub(r"^\*\*" + VERSION + r"\*\*　", f"**{version}**　", original, count=1, flags=re.M)
    updated = re.sub(r"Studio-Manual-" + VERSION + r"\.html", filename, updated)
    require(f"**{version}**　" in updated and f"]({GUIDE})" in updated
            and f"/docs/manual/{filename})" in updated, "请核对首页版本和在线、离线手册入口。")
    page = render(root, text, version)
    for target in re.findall(r"\]\(docs/manual/README\.md#([^)]+)\)", updated):
        require(f'<h2 id="{target}">' in page, f"首页链接失效 #{target}")
    output = (root / GUIDE).with_name(filename)
    if write:
        for path, value in [(output, page), (home, updated)]:
            if not path.exists() or read(path) != value:
                path.write_bytes(value.encode("utf-8"))
    else:
        require(original == updated and output.exists() and read(output) == page,
                "首页或离线手册未同步，请运行 python docs/manual-tools/sync.py --write 并提交结果。")
    return output


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--write", action="store_true", help="生成离线手册并同步首页")
    parser.add_argument("--previous", help="与上一正式发布的 Git 引用核对")
    args = parser.parse_args()
    try:
        output = sync(ROOT, args.write, args.previous)
        print(f"Manual OK: {output.name}")
    except (ValueError, OSError, subprocess.CalledProcessError) as error:
        raise SystemExit(f"Manual check failed: {error}")
