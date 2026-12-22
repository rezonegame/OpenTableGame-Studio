import test from "node:test";
import assert from "node:assert/strict";
import { create, piece } from "../src/model.ts";
import { initialLayout, layer } from "../src/layout.ts";
import { collectSet, commitSet, packSet, previewSet, unpackSet } from "../src/cardSet.ts";
import { membership, prepareIncoming, publishEntry, revertSet, snapshotOf } from "../src/setLibrary.ts";
import { useAsset, validEntries } from "../src/asset.ts";
import { parseArchive, personal, restorePlan } from "../src/archive.ts";

const image = "data:image/png;base64,YQ==";
const legacy = { name:"图标", media:{icon:image} };
const profile = rows => personal([],rows,null,[],null);
const exchange = entry => unpackSet(packSet(entry));
const wire = data => JSON.parse(JSON.stringify(data));

function versions() {
  const source = create(8);
  source.items = [piece("雨雪","card"),piece("晴天","card")];
  source.media = {icon:image};
  source.items[0].layout = initialLayout();
  source.items[0].layout.layers.push(layer("image","icon"));
  source.items[0].text = "关闭山路";
  const first = collectSet(source,source.items,"天气牌");
  source.items[0].text = "关闭北侧山路";
  source.media.icon = "data:image/png;base64,Yg==";
  source.items[1] = piece("骤雨","card");
  const second = collectSet(source,source.items,"天气牌 · 进阶",first.set);
  return {source,first,second,saved:publishEntry([first],second)[0]};
}

test("Publication keeps a single private snapshot and undo republishes old media under a fresh revision",()=>{
  const {first,second} = versions();
  const fresh = prepareIncoming([legacy],exchange(first));
  assert.equal(fresh.notice,"");
  const rows = publishEntry([legacy],fresh.item);
  assert.deepEqual(rows,[first,legacy]);
  const update = prepareIncoming(rows,exchange(second));
  assert.deepEqual(update.item,second);
  const [saved,icon] = publishEntry(rows,update.item);
  assert.deepEqual(icon,legacy);
  assert.deepEqual(rows,[first,legacy]);
  assert.deepEqual(saved.previousSet,first);
  assert.deepEqual(snapshotOf(saved),second);
  assert.deepEqual(exchange(saved),second);
  const same = prepareIncoming([saved],exchange(saved));
  assert.equal(same.same,true);
  assert.deepEqual(same.item,saved);
  assert.throws(()=>revertSet(first));
  const undo = revertSet(saved);
  assert.deepEqual(undo,{...first,set:{...first.set,version:3}});
  const [third] = publishEntry([saved],undo);
  assert.deepEqual(third.previousSet,second);
  assert.equal(third.previousSet.previousSet,undefined);
  assert.deepEqual(exchange(third),undo);
  assert.deepEqual(publishEntry([],third),[undo]);
  assert.equal(validEntries([legacy,third]),true);
  assert.deepEqual(saved.previousSet,first);
  assert.equal(revertSet(third).set.version,4);
});

test("Stale, divergent and foreign publications fork on import and never overwrite linked originals",()=>{
  const {first,second,saved} = versions();
  const foreign = structuredClone(second);
  foreign.set.version++;
  foreign.set.source.doc = crypto.randomUUID();
  for (const incoming of [first,{...second,name:"同版修订"},foreign]) {
    const rows = [saved];
    assert.throws(()=>publishEntry(rows,incoming));
    const fork = prepareIncoming(rows,exchange(incoming));
    assert.ok(fork.notice);
    assert.notEqual(fork.item.set.id,saved.set.id);
    assert.notEqual(fork.item.set.source.doc,incoming.set.source.doc);
    assert.deepEqual(fork.item.set.cards,incoming.set.cards);
    assert.equal(validEntries(publishEntry(rows,fork.item)),true);
    assert.deepEqual(rows,[saved]);
  }
});

test("Membership identifies additions, removals and edits by card identity across reordering",()=>{
  const {first,second} = versions();
  assert.deepEqual(membership(undefined,first),{added:["雨雪","晴天"],removed:[],changed:[],other:[]});
  second.set.cards.reverse();
  assert.deepEqual(membership(first,second),{added:["骤雨"],removed:["晴天"],changed:["雨雪"],other:["组名","图片"]});
  const settings = structuredClone(first);
  settings.set.coins++;
  settings.set.press = {flip:"long",bleed:1,marks:true};
  assert.deepEqual(membership(first,settings).other,["公式与开局值","打印设置"]);
  first.set.cards.reverse();
  assert.deepEqual(membership(first,exchange(first)),{added:[],removed:[],changed:[],other:[]});
});

test("Library and backup validation reject malformed, nested, unrelated or duplicate set snapshots",()=>{
  const {saved,first} = versions();
  assert.ok(validEntries([legacy,saved]));
  assert.throws(()=>useAsset(create(8),saved));
  const bad = [
    [saved,first],
    [{...legacy,previousSet:first}],
    [{...saved,name:" "}],
    [{...saved,card:{}}],
    [{...saved,media:{}}],
    [{...saved,previousSet:null}],
    [{...saved,previousSet:saved}],
  ];
  for (const corrupt of [
    p=>p.name=" ", p=>p.media={}, p=>p.set.version=saved.set.version,
    p=>p.set.id="别的牌组", p=>p.set.source.doc="别的文档",
    p=>p.set.cards.push(p.set.cards[0]), p=>p.set.cards[0].data.n=-1,
    p=>p.previousSet=first
  ]) {
    const copy = structuredClone(saved);
    corrupt(copy.previousSet);
    bad.push([copy]);
  }
  const archive = {format:"otgs.archive/1",created:1,rows:[],personal:profile([saved])};
  for (const rows of bad) {
    assert.equal(validEntries(rows),false);
    archive.personal.library = rows;
    assert.throws(()=>parseArchive(JSON.stringify(archive)),/素材库/);
  }
});

test("A restored source, both saved revisions and all linked draft histories share one isolated identity",()=>{
  const {source,first,saved} = versions();
  const target = create(8);
  commitSet(target,previewSet(target,first,{mode:"link"}));
  const history = [{label:"初稿",at:100,data:JSON.stringify(target),locked:true}];
  target.items[0].n = 7;
  const backup = parseArchive(JSON.stringify({
    format:"otgs.archive/1",created:1,personal:profile([saved]),
    rows:[{doc:target,history},{doc:source,history:[]}],
  }));
  const before = structuredClone(backup);
  // Even a byte-identical local asset must not receive edits from a restored source.
  for (const occupant of [first,saved]) {
    const local = profile([legacy,occupant]);
    const {rows,next,conflicts} = restorePlan(backup,local,false);
    assert.deepEqual(backup,before);
    assert.deepEqual(local.library,[legacy,occupant]);
    assert.deepEqual(next.library.slice(0,2),local.library);
    assert.equal(conflicts.length,1);
    const revived = next.library[2];
    const [live,origin] = rows;
    assert.notEqual(origin.doc.id,source.id);
    assert.notEqual(live.doc.id,target.id);
    assert.notEqual(revived.set.id,first.set.id);
    for (const v of [revived,revived.previousSet]) {
      assert.equal(v.set.id,revived.set.id);
      assert.equal(v.set.source.doc,origin.doc.id);
    }
    assert.equal(validEntries(next.library),true);
    assert.equal(live.history[0].locked,true);
    const prior = JSON.parse(live.history[0].data);
    assert.equal(prior.id,live.doc.id);
    for (const d of [prior,live.doc]) {
      assert.deepEqual(d.items.map(p=>p.setLink.id),[revived.set.id,revived.set.id]);
      assert.deepEqual(d.items.map(p=>p.setLink.item),first.set.cards.map(c=>c.item));
      const plan = previewSet(d,revived,{mode:"update"});
      assert.deepEqual(plan.rows.map(r=>r.kind),["update","add","missing"]);
      commitSet(d,plan);
      assert.equal(d.items[0].text,source.items[0].text);
      assert.equal(d.items[1].title,"晴天");
      assert.equal(d.items[2].title,"骤雨");
    }
    assert.equal(live.doc.items[0].n,7);
    assert.equal(prior.items[0].n,first.set.cards[0].data.n);
    assert.doesNotThrow(()=>parseArchive(JSON.stringify({...backup,rows,personal:next})));
    assert.equal(collectSet(origin.doc,origin.doc.items,"再次发布",revived.set).set.version,3);
  }
  const invalid = wire(backup);
  const draft = JSON.parse(invalid.rows[0].history[0].data);
  draft.items[0].setLink.version = -1;
  invalid.rows[0].history[0].data = JSON.stringify(draft);
  assert.throws(()=>parseArchive(JSON.stringify(invalid)));
});

test("A 2,000-card publication matches edits by identity and links only selected rows",()=>{
  const d = create(8);
  d.items = Array.from({length:2000},(_,i)=>piece("地点 "+i,"card"));
  const first = collectSet(d,d.items,"地点牌");
  d.items[1999].text = "抵达终点";
  d.items.reverse();
  const latest = exchange(collectSet(d,d.items,"地点牌",first.set));
  assert.deepEqual(membership(first,latest),{added:[],removed:[],changed:["地点 1999"],other:["牌序"]});
  const [stored] = publishEntry([first],latest);
  assert.equal(validEntries([stored]),true);
  const target = create(8);
  const selected = [d.items[0].id,d.items[1999].id];
  const plan = previewSet(target,stored,{mode:"link"});
  assert.equal(plan.rows.length,2000);
  commitSet(target,plan,false,selected);
  assert.deepEqual(target.items.map(p=>p.setLink.item),selected);
  assert.equal(target.items[0].text,"抵达终点");
});
