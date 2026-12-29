"""Exercise publication failures on temporary copies, never on a working draft."""
from pathlib import Path
import json
import shutil
import subprocess
import tempfile
import unittest

from sync import GUIDE, ROOT, sync


class ManualChecks(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.root = Path(tmp.name)
        self.guide = self.root / GUIDE
        self.guide.parent.mkdir(parents=True)
        self.style = self.root / "docs/manual-tools/manual.css"
        self.style.parent.mkdir()
        shutil.copyfile(ROOT / "docs/manual-tools/manual.css", self.style)
        self.home = self.root / "README.md"
        self.home.write_text(
            "**1.0.0**　[在线](docs/manual/README.md) [离线](/docs/manual/Studio-Manual-1.0.0.html)",
            encoding="utf8",
        )
        self.package = self.root / "package.json"
        self.package.write_text('{"version":"1.0.0"}')
        self.guide.write_text(
            "# OpenTableGame Studio 使用手册\n\n适用版本 **1.0.0**\n\n"
            "> **1.0.0 使用提示** 从画板选中便签再开始制作卡牌。\n\n"
            "[开局](#开局)\n\n## 开局\n\n![牌](a.png) [练习](winter.json)\n", encoding="utf8",
        )
        self.asset = self.guide.with_name("a.png")
        self.asset.write_bytes(b"sample")
        self.guide.with_name("winter.json").write_text("{}")
        self.offline = sync(self.root, write=True)

    def edit(self, before, after):
        self.guide.write_text(self.guide.read_text("utf8").replace(before, after), encoding="utf8")

    def git(self, *args):
        subprocess.run(["git", "-c", "user.name=test", "-c", "user.email=test@example.invalid",
                        *args], cwd=self.root, check=True, capture_output=True)

    def test_stale_offline_and_rebuild(self):
        self.edit("再开始", "再批量")
        with self.assertRaises(ValueError):
            sync(self.root)
        sync(self.root, write=True)
        self.assertEqual(self.offline, sync(self.root))
        self.assertIn("再批量", self.offline.read_text("utf8"))

    def test_windows_and_linux_json(self):
        practice = self.guide.with_name("winter.json")
        practice.write_bytes(b"{}\r\n")
        sync(self.root, write=True)
        practice.write_bytes(b"{}\n")
        sync(self.root)
        practice.write_bytes(b'{"changed":true}\n')
        with self.assertRaises(ValueError):
            sync(self.root)

    def test_asset_changes(self):
        self.asset.write_bytes(b"changed")
        with self.assertRaises(ValueError):
            sync(self.root)
        self.asset.unlink()
        with self.assertRaises(ValueError):
            sync(self.root, write=True)

    def test_missing_offline(self):
        self.offline.unlink()
        with self.assertRaises(ValueError):
            sync(self.root)

    def test_links(self):
        self.edit("#开局", "#错误")
        with self.assertRaises(ValueError):
            sync(self.root, write=True)

    def test_edition_review(self):
        self.git("init", "-q")
        self.git("add", ".")
        self.git("commit", "-qm", "previous")
        self.package.write_text(json.dumps({"version": "1.1.0"}))
        with self.assertRaises(ValueError):
            sync(self.root, write=True)
        self.edit("1.0.0", "1.1.0")
        sync(self.root, write=True)
        with self.assertRaisesRegex(ValueError, "只更换版本号"):
            sync(self.root, previous="HEAD")
        self.edit("再开始", "再批量")
        with self.assertRaises(ValueError):
            sync(self.root)
        sync(self.root, write=True)
        sync(self.root, previous="HEAD")

    def test_first_stable_tag_before_manual(self):
        self.git("init", "-q")
        self.package.write_text('{"version":"4.1.0"}')
        self.git("add", "package.json")
        self.git("commit", "-qm", "4.1.0")
        self.edit("1.0.0", "4.1.0")
        self.git("add", GUIDE)
        self.git("commit", "-qm", "first manual")
        self.package.write_text('{"version":"4.2.0"}')
        self.edit("4.1.0", "4.2.0")
        self.edit("再开始", "再批量")
        sync(self.root, write=True)
        sync(self.root, previous="HEAD^")


if __name__ == "__main__":
    unittest.main()
