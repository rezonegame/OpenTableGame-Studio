import assert from "node:assert/strict";
import {test} from "node:test";
import {catalogURL,conversation,explain} from "../src/assistant.ts";
import {freePosition} from "../src/transfer.ts";
import {materials,platforms,thread,clearThreads} from "../src/aiWorkspace.ts";
import {create,piece} from "../src/model.ts";

test("Seven presets and a local custom service, strict catalogue destinations",()=>{
 assert.equal(platforms.length,8);
 for(const p of platforms)assert.equal(catalogURL(p.url),p.url.replace("/chat/completions","/models"));
 assert.throws(()=>catalogURL("https://example.org/v1/chat/completions?key=x"));
 assert.throws(()=>catalogURL("https://example.org/other"));
 assert.match(explain(Error("服务返回 401")),/密钥/);
});
test("Bound history and scoped session conversations",()=>{
 const r={model:"mock",prompt:"继续",history:[{prompt:"问题",answer:"甲"}]};
 assert.deepEqual(conversation(r).slice(1).map(m=>m.content),["问题","甲","继续"]);
 assert.throws(()=>conversation({...r,history:Array(7).fill(r.history[0])}));
 assert.throws(()=>conversation({...r,history:[{prompt:"A",answer:"中".repeat(32000)}]}));
 thread("one").question="first";
 assert.equal(thread("two").question,"");
 clearThreads();
 assert.equal(thread("one").question,"");
});
test("Report context does not silently include a card; suggested notes do not stack",()=>{
 const d=create(5),card=piece("unrelated","card");
 d.items=[card];d.plays=[{text:"交付阶段"}];
 const picks=materials(d,card);
 assert.equal(picks[0].text(),"交付阶段");
 assert(!picks.some(v=>v.title.includes("unrelated")));
 const pos=freePosition(d);
 d.items.push(piece("建议","note",pos.x,pos.y));
 assert.notDeepEqual(pos,freePosition(d));
});