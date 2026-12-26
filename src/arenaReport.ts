import type { BalanceResult, BalanceRow, BalancePlan, BalanceExample } from "./balance.ts";
import type { Decision } from "./strategy.ts";
import { simulate } from "./engine.ts";
import type { Draft } from "./model.ts";
import { linkedGoal } from "./study.ts";
import { linkedPrice } from "./traceEvidence.ts";

export type Report={plan:BalancePlan;result:BalanceResult;label:string};
export type Sample={label:string;order:number[];decisions:Decision[]};
export const share=(n:number|null)=>n==null?"未排名":(100*n).toFixed(1)+"%";
export const spread=(rows:BalanceRow[])=>{
  const values=rows.flatMap(r=>r.win===null?[]:[r.win]);
  return values.length<2?null:Math.max(...values)-Math.min(...values);
};
export function gap(rows:BalanceRow[]){
  const x=spread(rows);
  return x===null?"—":(x*100).toFixed(1)+" 个百分点";
}
export function shift(before:number|null,after:number|null){
  if(before==null||after==null)return "—";
  const n=Number(((after-before)*100).toFixed(1));
  return (n>0?"+":"")+n.toFixed(1)+" 个百分点";
}
export function headline(r:BalanceResult){
  if(!r.settled) return r.pending?"待人工裁定，先核对基础分":r.stalled?"有必须执行的行动卡住了":"本批对局全部共同失败";
  if(r.players.length===1)return "基础均分 "+r.players[0].score.toFixed(2);
  if(r.draws===r.settled)return "所有已排名对局均为并列";
  return "玩家获胜份额相差 "+gap(r.players);
}
export function overview(r:BalanceResult) {
  return "已排名 "+r.settled+" / "+r.games+" 局 · 其中并列 "+r.draws+" 局 · 全员失败 "+r.failed+
    " 局 · 卡住 "+r.stalled+" 局 · 待裁定 "+r.pending+" 局";
}
export function conditions(p:BalancePlan) {
  return p.scenario.profile+" · "+p.scenario.players+" 人 · "+p.scenario.rounds+" 轮上限 · "+p.count+" 组 · "+
    (p.rotate!==false?"循环换座":"固定座位")+" · 起始编号 "+p.seed;
}
export function exampleFor(report:Report,example:BalanceExample) {
  const {scenario:c,strategies}=report.plan;
  const decisions:Decision[]=[];
  const seats=example.order.map(i=>strategies[i]);
  const game=simulate(c,example.seed,[],seats,undefined,undefined,{
    decision(d){
      // Never put alternatives inferred from someone's hand in the public timeline.
      const phase=c.phases[d.phase];
      if(phase.bid || phase.moves.some(m=>m.play))d.options=[];
      if(phase.bid){d.choice=-1;d.reason="所有人提交后统一揭示出价。"}
      else if(phase.moves.some(m=>m.play)){
        const s=seats[d.actor];
        const match=phase.moves[d.choice]?.name.trim()===s.action?.trim();
        const why=s.preset==="priority"?"按编排顺序选择。":s.preset==="random"?"从合法行动中随机选取。":
          match?"符合指定行动「"+s.action+"」，额外加 20。":"按分数、储备和风险权重选择。";
        d.reason=d.choice<0?"没有可用行动。":why+"其他手牌选项隐藏。";
      }
      decisions.push(d);
    },
  });
  if(!game.done||game.invalid||game.path.length!==example.choices.length||
      game.path.some((v,i)=>v!==example.choices[i]))throw Error("未能复现样本，请重新运行。");
  const sample:Sample={label:report.label+" · "+example.label,order:example.order,decisions};
  return {sample,run:{key:JSON.stringify(c),seed:example.seed,choices:game.path}};
}
function summary(reports:Report[]){
  return [
    conditions(reports[0].plan),
    ...reports.flatMap(({label,result:r,plan})=>[
      label+" · "+headline(r),
      "起始量 · "+plan.scenario.resources.map(v=>v.name+" "+v.start).join(" · "),
      overview(r),
      r.players.map((v,i)=>"P"+(i+1)+" "+plan.strategies[i].name+" "+share(v.win)+"（均分 "+v.score.toFixed(2)+"）").join(" · "),
      "座位份额差 "+gap(r.seats)+" · 无合法行动 "+r.blocked+" / "+r.visits+" 次",
    ]),
    "仅模拟已编排的行动。并列分摊，份额只计已排名局。请另用真人试玩核实。",
  ].join("\n");
}
export function simulationNote(d:Draft,reports:Report[],note:string,at=Date.now()):Draft["plays"][number]{
  return {id:crypto.randomUUID(),date:at,source:"simulation",tag:"平衡问题",price:linkedPrice(reports[0].plan.scenario)??d.price,
    configuration:reports[0].plan.scenario.profile,...linkedGoal(d),
    text:["自动试玩 · "+(note.trim()||"策略与座位对照"),summary(reports)].join("\n")};
}
import { literal } from "./studyReport.ts";
const line=(s:string)=>literal(s.replace(/[\n\r]+/g," "));
export function reportMarkdown(reports:Report[],note:string){
  const p=reports[0].plan;
  const out=["# 自动试玩与平衡分析",line(conditions(p)),line(note.trim()),"## 玩家决策"];
  p.strategies.forEach((s,i)=>out.push("P"+(i+1)+" · "+line(s.name)+" · "+(
    s.preset==="random"?"随机合法":s.preset==="priority"?"按序执行":
    "得分 "+s.points+" · 储备 "+s.reserve+" · 风险 "+s.risk+" · 出价 "+s.bid*10+"%"+
    (s.action?" · 偏好 "+line(s.action):"")+(s.resource?" · 囤积 "+line(s.resource):""))));
  for(const {label,result:r,plan:{scenario:c}} of reports){
    out.push("## "+line(label),headline(r),overview(r),
      "平均 "+r.rounds.toFixed(2)+" 轮 · "+r.steps.toFixed(1)+" 步 · 无合法行动 "+r.blocked+" / "+r.visits+" 次",
      "起始量 · "+c.resources.map(v=>line(v.name)+" "+v.start).join(" · "),
      "座位份额差 "+gap(r.seats));
    for(const [label,rows] of [["玩家",r.players],["座位",r.seats]] as const){
      rows.forEach((v,i)=>out.push(label+" "+(i+1)+" · "+share(v.win)+" · 基础均分 "+v.score.toFixed(2)+
        (v.low===null?"":" · 参考范围 "+share(v.low)+" 至 "+share(v.high))));
    }
    out.push("### 行动机会");
    for(const a of r.actions){
      const phase=c.phases[a.phase];
      out.push(line(phase.name)+" / "+line(phase.moves[a.action].name)+" · 进入 "+a.visits+" 次 · 可选 "+a.legal+" 次 · 选中 "+a.chosen+" 次");
    }
    out.push(...r.cautions.map(line));
  }
  out.push("并列分摊，份额只计已排名局。基础均分涵盖全部对局。参考范围按开局编号分组，假设各组独立，仅用于检查取样敏感性。",
    "模型只执行已编排的规则。请保留原作和参数，以便离线重算，另行组织真人试玩。");
  return out.filter(Boolean).join("\n\n")+"\n";
}
