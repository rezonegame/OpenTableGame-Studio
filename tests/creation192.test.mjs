import test from "node:test";
import assert from "node:assert/strict";
import { reactive } from "vue";
import { create, piece, resolved, validateDraft } from "../src/model.ts";
import { proposal, propose } from "../src/transfer.ts";
import { insert, methods, recordMethod } from "../src/methods.ts";
import { exercise, markdown, notesFor } from "../src/practice.ts";
import { printable, visiblePieces } from "../src/stage.ts";
import { collectCard, insertCard, cardChanges, applyCardUpdate } from "../src/cardAsset.ts";
import { syncCopy } from "../src/variables.ts";
import { sequence } from "../src/engine.ts";

const commit = (d,p) => validateDraft(JSON.parse(JSON.stringify({...d,...p.patch})),true);
const source = (p,to) => ({label:"转化",text:p.text,title:p.title,object:p,to});

test("A method exercise keeps indentation and can be converted, locally edited and undone without changing old layer filters",()=>{
  const d=create(9);
  const old=piece("旧稿","note");
  old.layer="设计方法";
  d.items=[old];
  d.stage={hidden:["设计方法"],muted:["设计方法 · 2"],skip:["制图"]};
  const x=exercise({name:"制图",prompts:["制作","试验"]});
  x.answers[0]="    弃置两张  \n    得到一枚  ";
  d.exercises=[x];
  const initial=JSON.stringify(d);
  const notes=notesFor(d,x);
  assert.equal(notes[0].text,x.answers[0]);
  assert.ok(markdown(x).includes(x.answers[0]));
  assert.deepEqual(d.stage,JSON.parse(initial).stage);
  assert.deepEqual(visiblePieces(d),notes);
  // Visibility and output are separate, even for the existing hidden note.
  assert.deepEqual(printable(d),[old,...notes]);
  assert.equal(notes[1].issue,"待验证");
  const src=source(notes[0],"新增卡牌");
  const before=JSON.stringify(d);
  const p=propose(d,src,proposal(d,src));
  assert.equal(JSON.stringify(d),before);
  const next=commit(d,p), card=next.items.at(-1);
  assert.equal(card.text,x.answers[0]);
  assert.equal(card.text,card.baseline.text);
  card.title="我的正式牌名";
  syncCopy(card,{title:"来源的新名称",text:"修订后的效果"});
  assert.equal(card.title,"我的正式牌名");
  assert.equal(card.text,"修订后的效果");
  assert.deepEqual(validateDraft(JSON.parse(before),true).items,d.items);
  assert.equal(JSON.parse(initial).items.length,1);
});

test("Restoring a pristine method snapshot does not re-create an edited draft on display",()=>{
  const d=create(9);
  const old=JSON.stringify(d);
  recordMethod(d,methods[0].name,[...methods[0].prompts]);
  assert.equal(JSON.stringify(d),old);
  const prompts=["设计一个目标"];
  recordMethod(d,"个人任务",prompts);
  prompts[0]="外部变化";
  assert.equal(d.methodDraft.prompts[0],"设计一个目标");
  const identity=d.methodDraft;
  recordMethod(d,"个人任务",[...identity.prompts]);
  assert.equal(d.methodDraft,identity);
  const restored=JSON.parse(old);
  recordMethod(restored,methods[0].name,[...methods[0].prompts]);
  assert.equal(JSON.stringify(restored),old);
  insert(restored,methods[0]);
  assert.equal(restored.links.length,methods[0].prompts.length-1);
});

test("Card transfers preserve private price, pile, category and copies while keeping a new identity",()=>{
  const d=create(1), card=d.items[0];
  Object.assign(card,{price:8,n:5,category:"天气",pile:"行动",text:"    支付 {价格×2+1} 枚。  "});
  for(const to of ["新增卡牌","新增便签","新增板块"]) {
    const s=source(card,to);
    const next=commit(d,propose(d,s,proposal(d,s)));
    const item=to==="新增板块"?next.atlas.tiles[0]:next.items.at(-1);
    assert.equal(item.price,8);
    assert.notEqual(item.id,card.id);
    assert.equal(item.text,card.text);
    if(to==="新增卡牌"){
      assert.equal(item.n,5);
      assert.equal(item.pile,"行动");
      assert.equal(item.category,"天气");
      assert.equal(resolved(next,item),resolved(d,card));
    }
  }
});

test("Rule transfer freezes only the source price override and rejects only a repeated paragraph, not a common suffix",()=>{
  const d=create(1), card=d.items[0];
  d.variables=[{name:"补给",value:3}];
  card.price=7;
  card.text="    支付 {价格×2+1} 枚，获得 {补给} 份。  ";
  const s=source(card,"追加规则"),v=proposal(d,s);
  const p=propose(d,s,v);
  assert.equal(p.after,"    支付 15 枚，获得 {补给} 份。  ");
  assert.match(p.impacts.join(" "),/局部价格/);
  const next=commit(d,p);
  assert.throws(()=>propose(next,s,v),/末尾/);
  const fragment={label:"尾词",text:"份。",to:"追加规则"};
  assert.equal(propose(next,fragment,proposal(next,fragment)).patch.rules,p.after+"\n\n份。");
  assert.equal(d.rules,"");
});

test("Linking a new action appends without trimming the rulebook's last hard break",()=>{
  const d=create(11);
  d.sequence=sequence();
  d.rules="最后一段  \n";
  const s={label:"练习",text:"补货",to:"新增行动"};
  const v=proposal(d,s);
  v.link=true;
  v.effects=[{id:d.sequence.resources[0].id,min:0,delta:1}];
  assert.equal(propose(d,s,v).patch.rules,d.rules+"\n\n[[流程]]");
});

test("Asset refresh respects an explicit local quantity override even when equal to the old value",()=>{
  const origin=reactive(create(1)), p=origin.items[0];
  p.n=4;
  const entry=collectCard(origin,p);
  const d=reactive(create(8)), card=insertCard(d,entry,true);
  card.countLink={formula:"价格*2",override:true};
  p.n=7;
  p.text="新版";
  const changed=collectCard(origin,p,entry.card);
  const rows=cardChanges(d,card,changed);
  assert.ok(rows.find(r=>r.key==="n").edited);
  const before=JSON.stringify(d);
  applyCardUpdate(d,card,changed,rows.filter(r=>r.changed&&!r.edited).map(r=>r.key));
  assert.equal(card.n,4);
  assert.equal(card.countLink.override,true);
  assert.equal(card.text,"新版");
  const restored=validateDraft(JSON.parse(before),true);
  assert.equal(restored.items[0].assetLink.version,1);
  assert.equal(restored.items[0].text,"");
});

test("An old card object or a different source cannot publish over the original library entry",()=>{
  const d=create(1), p=d.items[0];
  const entry=collectCard(d,p);
  d.items[0]={...p,text:"手动修改"};
  assert.throws(()=>collectCard(d,p,entry.card),/当前作品/);
  const other=create(1);
  assert.throws(()=>collectCard(other,other.items[0],entry.card),/原作品/);
  const second=piece("另一张","card");
  d.items.push(second);
  assert.throws(()=>collectCard(d,second,entry.card),/原作品/);
  assert.equal(collectCard(d,d.items[0],entry.card).card.data.text,"手动修改");
});
