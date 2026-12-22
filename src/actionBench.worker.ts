import { sampleBatch, emptyBatch } from "./actionBench.ts";
import type { Scenario } from "./engine.ts";

self.onmessage=({data}:{data:{sample:Scenario;seed:number;count:number}})=>{
  try {
    const result=emptyBatch();
    while(result.done<data.count){
      sampleBatch(data.sample,data.seed,result,Math.min(10,data.count-result.done));
      self.postMessage({result});
    }
  }catch(e){
    self.postMessage({error:e instanceof Error?e.message:String(e)});
  }
};
