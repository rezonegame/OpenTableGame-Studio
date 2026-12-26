import { isolateFamily, validateDraft, type Draft } from "./model.ts";

// A recovery fork retains local evidence and production history. It must not
// masquerade as a second copy of the same project source or family member.
export function conflictCopy(input: Draft) {
  const d = validateDraft(JSON.parse(JSON.stringify(input)), true);
  const old = d.id;
  d.id = crypto.randomUUID();
  d.date = Date.now();
  isolateFamily(d);
  if (d.project) d.project = { id:d.project.id, name:d.project.name };
  for (const b of d.bindings ?? []) if (b.source === old) b.source = d.id;
  for (const p of d.items) if (p.reference?.doc === old) p.reference.doc = d.id;
  return d;
}

type Row = Record<string, unknown>;
const same=(a:unknown,b:unknown)=>JSON.stringify(a)===JSON.stringify(b);
const labels:Record<string,string>={title:"名称",text:"正文",rules:"规则",n:"数量",countLink:"张数公式",price:"价格",layout:"排版",setup:"开局",family:"游戏家族",sequence:"机制编排",arena:"自动试玩",atlas:"版图",items:"设计对象",variables:"变量",value:"数值",plays:"试玩记录",goals:"设计目标",decisions:"修改决策",sessions:"试玩场次",forms:"离线问卷",links:"连线"};
export type Difference={field:string;mine:string;other:string;conflict:boolean};
function describe(value:unknown){
  if(value===undefined)return "无";
  const text=typeof value==="string"?value:JSON.stringify(value);
  return text.length>100?text.slice(0,100)+"…":text||"空白";
}
// Only match rows by stable identity and unchanged order. Coupled structures
// such as layouts, graphs and setup profiles are atomic.
export function reconcile(base:Draft, mine:Draft, other:Draft){
  if(base.id!==mine.id || other.id!==mine.id)throw Error("文档标识不一致");
  const changes:Difference[]=[];
  // An external replacement can retain the file ID but belong to a different
  // edition. Never fold its economics, rules or play logs into this family.
  const root = base.family;
  if ([mine.family,other.family].some(f => f?.group !== root?.group ||
      f?.key !== root?.key || f?.edition !== root?.edition || f?.lock !== root?.lock)) {
    const label = (d: Draft) => d.family ? d.family.name + " · " + d.family.edition + " · " + d.title : d.title;
    changes.push({field:"游戏家族或基础快照已变化，保留本地稿",mine:label(mine),other:label(other),conflict:true});
    return { draft: JSON.parse(JSON.stringify(mine)) as Draft, changes };
  }
  function merge(a:Row,b:Row,c:Row,prefix=""):Row{
    const out={...b};
    for(const key of new Set([...Object.keys(a),...Object.keys(c)])){
      if(!prefix && ["tool","date","id","version"].includes(key))continue;
      const x=a[key],y=b[key],z=c[key];
      if(same(x,z)||same(y,z))continue;
      if(!prefix && (key==="items" || key==="variables") && Array.isArray(x)&&Array.isArray(y)&&Array.isArray(z)){
        const id=key==="items"?"id":"name";
        if(x.length===y.length && x.length===z.length && x.every((r,i)=>r[id]===y[i][id]&&r[id]===z[i][id])){
          out[key]=x.map((r,i)=>merge(r,y[i],z[i],(y[i].title||y[i].name||"对象 "+(i+1))+" · "));
          continue;
        }
      }
      const conflict=!same(x,y);
      changes.push({field:prefix+(Object.hasOwn(labels,key)?labels[key]:key),mine:describe(y),other:describe(z),conflict});
      if(!conflict){
        if(z===undefined)delete out[key];
        else Object.defineProperty(out,key,{value:z,enumerable:true,configurable:true,writable:true});
      }
    }
    return out;
  }
  const draft=merge(base,mine,other) as Draft;
  return {draft,changes};
}
