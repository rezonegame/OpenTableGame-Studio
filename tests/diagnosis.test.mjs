import {test} from "node:test";
import assert from "node:assert/strict";
import {scenario, sequence, simulate, survey} from "../src/engine.ts";
import {create} from "../src/model.ts";

test("An unavailable delivery can lack both the card and the goods",()=>{
  const d=create(11), s=sequence(), c=scenario(d,s);
  c.rounds=1;
  c.resources[0].start=0;
  c.resources[0].name="货物";
  c.phases=[{name:"交付",once:false,moves:[
    {name:"加急",play:"express",amount:0,effects:[{id:c.resources[0].id,min:1,delta:-1}]},
    {name:"普通",amount:0,effects:[{id:c.resources[0].id,min:1,delta:-1}]}
  ]}];
  const batch=survey(c,42,2,"random");
  batch.run(0);
  batch.run(1);
  const result=batch.summary();
  assert.equal(result.forced[0],2*c.players);
  assert.equal(result.stalled,0);
  assert.deepEqual(result.obstacles.map(v=>v.reason),["缺少指定手牌 + 货物不足","货物不足"]);
  assert.equal(result.obstacles[0].count,2*c.players);
  assert.equal(result.obstacles[0].seed,42);
  assert.deepEqual(simulate(c,42,[]).blocked,["手中没有这张牌","货物 还差 1"]);
  c.phases[0].required=true;
  const required=survey(c,42,1,"random");
  required.run(0);
  assert.equal(required.summary().stalled,1);
  assert.equal(required.summary().obstacles[1].count,1);
});