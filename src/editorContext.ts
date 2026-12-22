import type { Draft } from "./model.ts";


type Context = {
  atlas?: {shape:"square"|"hex"; free:boolean; brushes:Partial<Record<"square"|"hex",string>>; part?:string};
  paper?: {only:boolean; expanded:string[]};
  proof?: {open:boolean; board:string; range:string; part:string};
  kitCards?: {page:number; query:string; missing:boolean};
  batch?: {filter:string; page:number; ids:string[]; top?:number; origin?:{filter:string;page:number;top:number}};
  proofCard?: {query:string;reverse:boolean};
  board?: [number,number,number];
  offsets?: Record<string,{top:number;caret?:[number,number,number]}>;
  workspace?: { query:string; group:string; only:boolean; scale:number; list:boolean; page:number; quick:boolean; ruleMode:number };
  analysisOpen?: boolean;
  comparison?: { name: string; candidate: number };
  sequence?: { stage: number; tab: number; action: number; expand: boolean; handoff: boolean };
  table?: { selected?: string; zoom: number; fitted: boolean };
  practice?: {index:number;step:number};
  methodMode?:number;
  playFilters?:{origin:string;query:string;tag:string;round:string;issue:boolean};
  lab?:{title:string;compare:string};
};

// Restore views while this draft is open, without journaling navigation or
// retaining the document (and its media) after its last tab is closed.
const contexts = new WeakMap<Draft, Context>();
export function editorContext(d: Draft): Context {
  let context = contexts.get(d);
  if (!context) {
    context = {};
    contexts.set(d, context);
  }
  return context;
}

// Undo replaces the draft object. Its views belong to the same open tab.
export function carryContext(previous:Draft, next:Draft) {
  const context=contexts.get(previous);
  if (context && previous.id===next.id) contexts.set(next,context);
}
export function releaseContext(d:Draft) { contexts.delete(d) }
