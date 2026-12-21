import {test} from "node:test";
import assert from "node:assert/strict";
import {catalog, toolByKey, toolById, groups, isTool, taskSpaces, viewFor, visibleTools} from "../src/catalog.ts";
import {tools, create, validateDraft} from "../src/model.ts";
import {presets, preferences, readPreferences} from "../src/workspace.ts";

test("Tool storage IDs, directory coverage and default task workspaces",()=>{
  const ids = Array.from({length:12},(_,i)=>i);
  assert.deepEqual(catalog.map(t=>t.id),ids);
  assert.deepEqual(groups.flatMap(g=>g.ids).sort((a,b)=>a-b),ids);
  assert.equal(new Set(catalog.map(t=>t.key)).size,12);
  for(const i of ids){
    const d=JSON.parse(JSON.stringify(create(i)));
    assert.equal(d.tool,i);
    assert.equal(toolByKey.get(toolById.get(i).key).id, i);
    assert.ok(validateDraft(d));
    assert.equal(tools[i],catalog[i].title);
    assert.ok(taskSpaces[i].includes(i));
  }
  for(const n of [12,-1,0.1,"0","length",null,undefined])assert.equal(isTool(n),false);
  assert.ok(catalog[0].aliases.includes("构思画板"));
});

test("Per-game views, temporary tools and user-defined order stay independent",()=>{
  const raw=JSON.stringify({active:[10,0,3],minimal:true});
  const view=viewFor(2,raw);
  assert.deepEqual(visibleTools(view.active,2),[10,0,3,2]);
  assert.deepEqual(visibleTools(view.active,10),[10,0,3]);
  assert.deepEqual(view.active,[10,0,3]);
  assert.equal(view.minimal,true);
  assert.deepEqual(viewFor(1,null).active,[1,4,8]);
  assert.deepEqual(viewFor(1,raw,[6,1]).active,[6,1]);
  assert.deepEqual(viewFor(7,"{").active,[7,4]);
  assert.deepEqual(viewFor(5,JSON.stringify({active:[11,99],minimal:true})),{active:[5,10],minimal:false});
});

test("RC1 presets retain order, including an explicit all-tools choice",()=>{
  assert.deepEqual(presets.slice(0,5).map(x=>x.name),["全部组件","创意构思","卡牌制作","机制测试","仅画板"]);
  const prefs=preferences(null);
  prefs.saved.push({name:"个人",ids:[11,3,0]});
  const valid=readPreferences(JSON.stringify(prefs));
  assert.deepEqual(valid,prefs);
  assert.equal(viewFor(0,null,valid.active).active.length,12);
  for(const s of ["{",null,"",JSON.stringify({...prefs,active:[0,0]})])
    assert.equal(readPreferences(s),undefined);
});
