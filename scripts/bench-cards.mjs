// Run with NODE_ENV=production. Compare the eager print snapshot against
// the reactive card rows using the same draft size, edit and Vue runtime.
// This deliberately excludes UI paint, autosave and filesystem I/O.
import {computed,ref} from "vue";
import {create,piece,manifest} from "../src/model.ts";
import {initialLayout} from "../src/layout.ts";
import {useCardRows} from "../src/cardRows.ts";
const size=2000;
function bench(live){
  const d=create(1);
  d.items=Array.from({length:size},(_,i)=>({...piece("订单 "+i,"card",0,0,"支付 {价格} 金币"),layout:initialLayout()}));
  for (const {p,key,total} of manifest(d)) d.made[p.id]={key,n:total};
  const doc=ref(d);
  const rows=live ? useCardRows(doc) : computed(()=>manifest(doc.value));
  const pending=computed(()=>rows.value.reduce((sum,r)=>sum+r.n,0));
  const started=performance.now();
  if(pending.value!==0) throw Error();
  const init=performance.now()-started,times=[];
  for(let i=0;i<12;i++) {
    const t0=performance.now();
    doc.value.items[0].text="编辑 "+i;
    if(pending.value!==1) throw Error();
    times.push(performance.now()-t0);
  }
  times.splice(0,3);
  times.sort((a,b)=>a-b);
  console.log(live?"on-demand":"full", "init", init.toFixed(1), "median change + count", times[4].toFixed(1), "ms", times.map(x=>x.toFixed(1)).join(" "));
}
bench(false);
bench(true);
