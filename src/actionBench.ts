import { concerns, scenario, sampleSeed, simulate, validSequence, type Scenario } from "./engine.ts";
import type { Draft } from "./model.ts";

export type SetupCase = { label:string; index:number; amount:number };
export type ActionResult = {
  allowed:boolean;
  failure:boolean;
  reason:string;
  changes:{name:string;shared:boolean;before:number;after:number}[];
  hit?:number;
  hand?:[number,number];
};
export type BatchResult = {
  done:number; legal:number; losses:number; firstLegal?:number; firstBlocked?:number;
  blockers:Record<string,number>;
};

// Take one normal move out of its phase. Leave the game itself, its random
// stream, previous play and other players' private information untouched.
export function actionFixture(d:Draft,stage:number,action:number) {
  const s=d.sequence;
  if(!s||!validSequence(s))throw Error("请先在机制编排中补齐行动和资源。");
  const c=scenario(d,s);
  const phase=c.phases[stage], move=phase?.moves[action];
  if(!phase||!move||phase.bid)throw Error("请选择一条普通行动。暗标需要多位玩家提交，可在回合推演中验证。");
  // This is the first decision of a nonterminal round. Keep immediate shared
  // loss checks, card triggers, limits and recycling. Do not score a full game.
  const probe:Scenario={...c,rounds:2,goal:0,review:undefined,rotate:false,
    phases:[{...phase,once:false,required:false,moves:[move]}]};
  const errors=concerns(probe);
  if(errors.length)throw Error(errors.join("。"));
  return probe;
}

export function testCases(c:Scenario) {
  const cases:SetupCase[]=[{label:"按本稿开局",index:-1,amount:0}];
  const m=c.phases[0].moves[0];
  for(const effect of m.effects){
    const index=c.resources.findIndex(r=>r.id===effect.id);
    const r=c.resources[index];
    const threshold=Math.max(effect.min,-effect.delta);
    if(threshold>0){
      cases.push({label:r.name+" 刚好够",index,amount:threshold},
        {label:r.name+" 少 1",index,amount:threshold-1});
    }
    if(r.limit&&effect.delta>0){
      cases.push({label:r.name+" 已满",index,amount:r.limit});
    }
    if(effect.delta<0 && c.floors?.some(b=>b.id===r.id&&b.immediate)){
      const floor=Math.max(...c.floors.filter(b=>b.id===r.id&&b.immediate).map(b=>b.min));
      cases.push({label:r.name+" 留在底线",index,amount:floor-effect.delta});
    }
  }
  // Suggested starting points must be valid in this game's resource economy.
  return cases.filter(t=>t.index===-1 || t.amount<=(c.resources[t.index].limit||9999));
}

export function withCondition(c:Scenario,index:number,amount:number) {
  if(index===-1)return c;
  if(!c.resources[index]||!Number.isSafeInteger(amount)||amount<0||amount>9999)
    throw Error("资源数量请填 0 至 9999 之间的整数。");
  if(c.resources[index].limit&&amount>c.resources[index].limit)
    throw Error(c.resources[index].name+" 的起始值超过上限 "+c.resources[index].limit+"。");
  return {...c,resources:c.resources.map((r,i)=>index===i?{...r,start:amount}:r)};
}

export function tryAction(c:Scenario,seed:number):ActionResult {
  if(!Number.isSafeInteger(seed)||seed<1||seed>999999)throw Error("发牌编号请填 1 至 999999 之间的整数。");
  const before=simulate(c,seed,[]);
  const reason=before.verdict||before.blocked[0];
  if(reason)return {allowed:false, failure:!!before.failure, reason, changes:[]};
  const after=simulate(c,seed,[0]);
  if(after.invalid)throw Error("这一步与当前条件不兼容。");
  const changes=c.resources.flatMap((r,i)=>{
    const a=before.slots[i][0], b=after.slots[i][0];
    return a===b?[]:[{name:r.name,shared:r.shared,before:a,after:b}];
  });
  return {allowed:true, failure:!!after.failure, reason:after.failure,
    changes, hit:after.scores[0]-before.scores[0],
    hand:c.hand?[before.hands[0].length,after.hands[0].length]:undefined};
}

export function emptyBatch():BatchResult {
  return {done:0,legal:0,losses:0,blockers:{}};
}
// Only a summary crosses the worker boundary. No hand contents or secret bids.
export function sampleBatch(c:Scenario,seed:number,result:BatchResult,count:number){
  for(let n=0;n<count;n++){
    const id=sampleSeed(seed,result.done);
    const step=tryAction(c,id);
    result.done++;
    if(step.allowed){
      result.firstLegal??=id;
      result.legal++;
      if(step.failure)result.losses++;
    }else{
      result.firstBlocked??=id;
      result.blockers[step.reason]=(result.blockers[step.reason]??0)+1;
    }
  }
  return result;
}
