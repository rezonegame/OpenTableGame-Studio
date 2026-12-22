import test from "node:test";
import assert from "node:assert/strict";
import { core, parsePack, empty, install, readShelf, catalog, find, checklist } from "../src/resources.ts";
import { suggestKnowledge } from "../src/knowledge.ts";
import { tasks, taskFor, relatedEntries, toolFor, changeSummary } from "../src/knowledgePaths.ts";
import { scenario, checkResult } from "../src/knowledgeChecks.ts";
import { create, piece } from "../src/model.ts";
import { toolByKey } from "../src/catalog.ts";

const builtIn = catalog(empty());
test("Every workspace suggestion and built-in relation resolves offline", () => {
  assert.deepEqual(parsePack(JSON.stringify(core)), core);
  for (const tool of [undefined, ...Array.from({length:12},(_,i) => create(i))]) {
    const hit = suggestKnowledge(tool);
    assert.equal(builtIn.find(e => e.key === hit.key)?.name, hit.title);
    assert.ok(hit.reason.length);
  }
  assert.deepEqual(new Set(builtIn.map(taskFor)), new Set(Object.keys(tasks)));
  for (const entry of builtIn) {
    assert.ok(entry.when && toolByKey.has(toolFor(entry)), entry.name);
    const next = relatedEntries(entry,builtIn);
    assert.equal(next[0].entry.key, entry.related[0].key);
    assert.equal(next[0].reason, entry.related[0].reason);
    assert.ok(next.length <= 3);
    assert.equal(new Set([entry, ...next.map(e => e.entry)]).size,next.length+1);
  }
});
test("Find by practical problem and put exact titles first", () => {
  for (const name of ["资源转换","工人放置","人数缩放"]) {
    assert.equal(find(builtIn,name,"","")[0]?.name,name);
  }
  assert.ok(find(builtIn,"起手不足","","").every(e=>e.check==="hand"));
  assert.ok(find(builtIn,"起手不足","","").length >= 2);
  assert.equal(find(builtIn,"合作 信息","","")[0].name,"合作与信息限制");
});

const pack = {format:"otgs.resources/1",id:"snow",title:"雪山",version:1,entries:[
  {id:"start",kind:"诊断",name:"首轮补给",tags:["雪山"],prompts:["发给玩家补给。"],task:"opening",
    when:"开局只有一套工具。",check:"hand",related:[{key:"snow/rest",reason:"补给发完之后"}]},
  {id:"rest",kind:"诊断",name:"补给不足",tags:["雪山"],prompts:["还有别的行动吗？"],
    related:[{key:"core/lock",reason:"检查死锁"}]},
]};
function readWith(patch) {
  return parsePack(JSON.stringify({...pack,entries:[{...pack.entries[0],...patch},pack.entries[1]]}));
}
test("Packs only link to local entries and select checks from the built-in list", () => {
  assert.deepEqual(readWith({command:"anything",script:"anything"}),pack);
  for(const patch of [{task:"__proto__"},{check:"constructor"},{check:"run()"},
    ...["snow/unknown","snow/start","core/unknown","core/lock/","https://example.org"].map(key=>({related:[{key,reason:"帮助"}]}))
  ]) assert.throws(()=>readWith(patch));
  const rows=catalog(install(empty(),readWith({})));
  const [entry]=find(rows,"工具","","snow");
  assert.equal(toolFor(entry),"setup");
  const follow = relatedEntries(entry,rows)[0].entry;
  assert.equal(follow.name,"补给不足");
  assert.equal(relatedEntries(follow,rows)[0].entry.key,"core/lock");
});
test("Updating a disabled pack previews removed favorites and keeps valid ones", () => {
  const shelf=install(empty(),readWith({}));
  shelf.stars=["snow/start","snow/rest","core/lock"];
  shelf.disabled=["snow"];
  const next=parsePack(JSON.stringify({...pack,version:2,entries:[
    {...pack.entries[1],name:"补给用尽"}, {...pack.entries[1],id:"track",name:"记录轮次"},
  ]}));
  assert.deepEqual(changeSummary(shelf,next),{
    added:["记录轮次"],changed:["补给用尽"],removed:["首轮补给"],favorites:1,previous:1
  });
  const updated=readShelf(JSON.stringify(install(shelf,next)));
  assert.deepEqual(updated.stars,["snow/rest","core/lock"]);
  assert.equal(find(catalog(updated),"","","snow").length,0);
  updated.disabled=[];
  assert.equal(find(catalog(updated),"","","snow",updated.stars)[0].name,"补给用尽");
});
test("Draft values are copied, trial changes stay local and a checklist records the observed result", () => {
  const d=create(6), p=piece("风雪","card");
  p.pile="天气";
  d.items=[p];
  const profile=d.setup.profiles[0];
  profile.hand={pile:"天气",start:3,limit:4};
  profile.cards[p.id]=5;
  const snapshot=JSON.stringify(d);
  const test=scenario("hand",d);
  assert.deepEqual(test.fields.map(f=>f.value),[2,3,5]);
  assert.match(checkResult(test),/还差 1 张/);
  const row=builtIn.find(e=>e.key===suggestKnowledge(d).key);
  const taken = new Map([[row.key,checkResult(test)]]);
  test.fields[1].value=5;
  assert.match(checkResult(test),/超过本稿手牌上限/);
  test.fields[1].value=2.5;
  assert.equal(checkResult(test),undefined);
  assert.match(checklist([row],taken),/还差 1 张/);
  assert.match(checkResult(scenario("bank",d)),/剩余 8 枚/);
  assert.equal(JSON.stringify(d),snapshot);
  d.setup.selected=1;
  assert.match(checkResult(scenario("bank",d)),/还差 4 枚/);
  const scale=scenario("scale");
  scale.fields[0].value=96.8;
  assert.match(checkResult(scale),/横向 -3.2%，纵向 0%/);
});
