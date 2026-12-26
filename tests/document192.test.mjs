import test from "node:test";
import assert from "node:assert/strict";
import {documentLabel,familyCaption,matchesDocument} from "../src/documentIdentity.ts";

test("same title can be found by edition, family, role, project and component alias",()=>{
  const a={title:"风暴季",project:{name:"Table A"},family:{kind:"expansion",name:"雾港",edition:"1.0"},tool:1};
  const b={...a,family:{...a.family,edition:"1.1"}};
  const terms="雾港 1.1 扩展 风暴 table 牌组".split(" ");
  assert(!matchesDocument(a,terms));
  assert(matchesDocument(b,terms));
  assert.notEqual(documentLabel(a),documentLabel(b));
  assert.equal(familyCaption(b),"1.1 · 雾港 · 普通扩展");
});
test("ordinary documents keep their name and never scan content",()=>{
  const d={title:"",tool:0,get items(){throw new Error("unused")}};
  assert.equal(documentLabel(d),"未命名");
  assert.equal(familyCaption(d),"");
  assert(matchesDocument(d,["便签","未命名"]));
  assert(!matchesDocument(d,["基础游戏"]));
});
