import test from "node:test";
import assert from "node:assert/strict";
import { initialLayout, layoutFile, matchingTabs, readLayout, recentTabs } from "../src/desk.ts";

test("layout presets follow the original design task", () => {
  for (const [tool, pane] of [[8,"card"],[11,"rules"],[2,"setup"],[7,"kit"],[10,"play"]]) {
    const l = initialLayout(tool);
    assert.equal(l.enabled, false);
    assert.equal(l.pane, pane);
  }
});

test("desktop layouts are bounded and cannot transport project data", () => {
  const l = { ...initialLayout(8), dock:"bottom", width:5, height:1e8 };
  const file = layoutFile({ ...l, id:"private", pinned:"private", content:"private" });
  assert.ok(!file.includes("private"));
  assert.deepEqual(readLayout(file),{ ...l, width:292, height:540 });
  for (const raw of ["[", "null", "{}", '""', file.replace('"version":1','"version":2'),
      file.replace("bottom","center"), file.replace("card","actions"), file.repeat(70)])
    assert.equal(readLayout(raw),undefined);
});

test("resume uses only current drafts, in order, and keeps the active document", () => {
  const docs = Array.from({length:45},(_,i) => ({id:String(i)}));
  assert.deepEqual(matchingTabs(["missing","4","1","4",null],docs),[docs[4],docs[1]]);
  assert.deepEqual(matchingTabs(1,docs),[]);
  const latest = recentTabs(docs.map(d=>d.id),"1");
  assert.equal(latest.length,32);
  assert.equal(matchingTabs(latest,docs)[0],docs[1]);
  assert.equal(matchingTabs(latest,docs).at(-1),docs.at(-1));
});
