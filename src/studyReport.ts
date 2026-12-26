import { originLabel, elapsed } from "./trialLog.ts";
import { label } from "./production.ts";
import { traceMode } from "./traceEvidence.ts";
import { targetKinds, type TargetChangeSet } from "./target160.ts";
import { goalTest, measured, ratings, cautions, comparison } from "./study.ts";
import type { Draft } from "./model.ts";

// Untrusted player replies and imported titles must never become active HTML,
// Markdown images or links. Only fixed strings below introduce formatting.
export function literal(text:string){
  return text.replace(/&/g,"&amp;").replace(/</g,"&lt;").replace(/>/g,"&gt;")
    .replace(/[\\`*_\[\]~|#!]/g,"\\$&")
    .replace(/:\/\//g,"&#58;//")
    .replace(/(^|\n)(\s*)([-+=]|\d+[.)])(?=\s|$)/g,"$1$2\\$3")
    .replace(/\r\n?|\n/g,"  \n");
}
export function studyReport(d:Draft):string{
  const goals=d.goals??[], sessions=d.sessions??[], decisions=d.decisions??[];
  const titles=new Map([
    ...d.items.map(p=>[p.id,p.title] as const),
    ...(d.atlas?.tiles??[]).map(t=>[t.id,t.title] as const),
    ...(d.setup?.supplies??[]).map(t=>[t.id,t.name] as const),
  ]);
  const date=(t:number)=>new Date(t).toLocaleString();
  const notes=d.plays;
  function index(rows:{id?:string}[],name:string){
    return new Map(rows.flatMap((x,i)=>x.id?[[x.id,name+" "+(rows.length-i)] as const]:[]));
  }
  const goal=index(goals,"目标"), session=index(sessions,"场次"), decision=index(decisions,"决策"), evidence=index(notes,"记录");
  const records=(ids:string[])=>ids.map(id=>evidence.get(id)??"已移除").join("、");
  const lines:string[]=[];
  const add=(s:string)=>lines.push(s);
  function field(name:string,s?:string){
    if(s?.trim())add(name+" · "+literal(s));
  }
  function target(t?:TargetChangeSet){
    if(!t)return;
    const b=t.before;
    field(targetKinds[b.kind],b.label||"未命名");
    function description(name:string,p:typeof b){
      const raw=p.text.replace(/\[\[([^\]]+)\]\]/g,(_,id:string)=>{
        if(id==="流程"||id==="牌库"||id.startsWith("牌库:"))return "「"+id+"」";
        const amount=id.startsWith("数量:");
        return "「"+(titles.get(amount?id.slice(3):id)||"已移除")+(amount?"数量":"")+"」";
      });
      field(name,raw||"正文为空");
      if(p.resolved!==undefined&&!p.resolved.includes("[["))field("当时显示",p.resolved);
    }
    description(t.after?"修改前":"关联内容",b);
    if(t.after){
      description("修改后",t.after);
      field("修改时的影响",t.impact);
    }
  }
  add("# "+literal(d.title)+" · 试玩复盘");
  add("设计目标 "+goals.length+" 项 · 试玩 "+sessions.length+" 场 · 决策 "+decisions.length+" 项 · 记录 "+notes.length+" 条");
  if(notes.length)add("现场观察与匿名回答用于判断玩家体验。模拟分析和虚拟试摆单列来源，只说明所测条件下的结果。");
  for(const g of goals){
    add("## "+goal.get(g.id)+" · "+literal(g.title));
    field("假设",g.hypothesis);
    field("观察标准",g.criterion);
    field("计数标准",goalTest(g));
    target(g.target);
  }
  const byId=new Map(sessions.map(s=>[s.id,s]));
  for(const a of decisions){
    add("## "+decision.get(a.id)+" · "+a.strategy+" · "+goal.get(a.goalId));
    add(date(a.at)+" · 依据 "+records(a.evidence));
    const base=a.baseline?byId.get(a.baseline):undefined;
    if(a.baseline)add("对照 · "+session.get(a.baseline));
    field("选择理由",a.reason);
    field("下一步",a.plan);
    target(a.target);
    if(!a.target?.after)add("记录决策时未同步改写原稿。");
    if(!a.reviews?.length&&a.strategy!=="保留原案")add("尚未给出复测结论。");
    for(const r of a.reviews??[]){
      const s=byId.get(r.sessionId);
      add("### "+session.get(r.sessionId)+" · 复测判断 · "+r.outcome+" · "+date(r.at));
      field("判断理由",r.reason);
      if(r.evidence.length)add("判断时的现场依据 · "+records(r.evidence));
      if(base&&s){
        if(base.test?.metric||s.test?.metric)add("观察计数 · "+measured(base)+" → "+measured(s));
        for(const row of comparison(d,base,s))field("同题评分（导出时）",row.q+" · "+row.left+" → "+row.right);
        field("比较时留意",cautions(base,s).join("、"));
      }
    }
  }
  const runs=new Map(d.runs?.map(r=>[r.id,r]));
  for(const [i,s] of sessions.entries()){
    add("## 场次 "+(sessions.length-i)+" · "+literal(s.title));
    add(date(s.start)+" · "+(s.end?elapsed(s.end-s.start):"进行中")+
      (s.goalId?" · "+goal.get(s.goalId):"")+(s.decisionId?" · 复测"+decision.get(s.decisionId):""));
    field("版本",s.edition);
    field("本场配置",s.config+" · 价格 "+s.price);
    const batches=s.batches?.length?s.batches:(s.batchIds??[s.batch]).flatMap(id=>{
      const r=runs.get(id);
      return r?[label(r)]:[];
    });
    field("制作批次",batches.length?batches.join("\n"):"未指定批次");
    field("验证问题",s.issueTitle);
    if(s.test){
      field("本局目标",s.test.title);
      field("本局标准",s.test.criterion);
      field("本局假设",s.test.hypothesis);
      if(s.test.metric)field("本局计数",goalTest(s.test)+" · "+measured(s));
      target(s.test.target);
    }
    if(s.scores?.length)add("得分 · "+s.scores.join(" / "));
    if(s.id)for(const [q,{sum,n}] of ratings(d,s))field("匿名评分",q+" · "+(sum/n).toFixed(1)+" / 5 · "+n+" 份");
    if(s.events.length)field("现场事件",s.events.map(e=>elapsed(e.at-s.start)+" · "+e.name).join("\n"));
  }
  for(const [i,v] of notes.entries()){
    add("## "+(v.trace?"模拟分析":originLabel(v))+" · "+date(v.date)+" · "+
      literal(v.configuration??"默认")+(v.trace?"":" · 价格 "+v.price));
    add("记录 "+(notes.length-i)+(v.goalId?" · "+goal.get(v.goalId):"")+(v.sessionId?" · "+session.get(v.sessionId):""));
    field("角色",v.role);
    field("分类",v.tag);
    if(v.round!==undefined)add(v.round?"第 "+v.round+" 回合":"开局");
    for(const id of v.followUps??[])field("跟进",titles.get(id)||"已移除");
    field("验证问题",v.issueTitle);
    if(v.trace)field("步骤规则",traceMode(v.trace)+" · 第 "+v.trace.step+" 步 · "+v.trace.rule);
    add(literal(v.text));
  }
  return lines.join("\n\n")+"\n";
}
