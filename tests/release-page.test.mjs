import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { releasePage } from "../scripts/release-page.mjs";

const workflow = readFileSync(
  new URL("../.github/workflows/desktop.yml", import.meta.url),
  "utf8",
);
const files = [
  "Studio-Windows-x64.exe",
  "Studio-Portable.html",
];
for (const channel of ["nightly", "beta", "stable"]) {
  test(`Download links follow the ${channel} channel and uploaded filenames`, () => {
    const notes = "新版\n\n- 更新内容";
    const page = releasePage("org/studio", channel, notes);
    const urls = [...page.matchAll(/\]\((https:[^)]+[/]download[/][^)]+)\)/g)].map(
      (match) => match[1],
    );
    assert.deepEqual(
      urls,
      files.map(
        (file) =>
          `https://github.com/org/studio/releases/download/studio-${channel}/${file}`,
      ),
    );
    const upload = workflow
      .split("\n")
      .find(
        (line) => line.includes("gh release upload") && line.includes(".exe"),
      );
    for (const file of files) assert.ok(upload.includes(file));
    assert.ok(page.includes("/releases/tag/studio-native-v0.6.2"));
    assert.ok(page.endsWith(notes + "\n"));
  });
}
test("Release pages reject missing repositories or unknown channels", () => {
  assert.throws(() => releasePage(undefined, "stable", ""));
  assert.throws(() => releasePage("org/studio", "latest", ""));
});

test("Only Windows builds native code, and both deliverables gate publication",()=>{
 assert.doesNotMatch(workflow,/macos-latest|AppImage|\.dmg|linux-x86_64|macos-aarch64/);
 assert.match(workflow,/needs: \[desktop, portable\]/);
 assert.match(workflow,/npm run portable/);
});

test("Main publishes one current release at the existing update URL", () => {
  assert.match(workflow, /STUDIO_CHANNEL: nightly/);
  assert.match(workflow, /--prerelease=false --latest /);
  assert.doesNotMatch(workflow, /--prerelease(?: |$)|--latest=false/);
  assert.match(workflow, /git\/refs\/tags\/\$tag.*sha="\$GITHUB_SHA"/);
  assert.doesNotMatch(releasePage("org/studio", "nightly", ""), /预览版|预发布|Nightly/);
});
