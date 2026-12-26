import { balanceBatch, type BalanceMessage, type BalancePlan } from "./balance.ts";

self.onmessage = ({data}: {data: BalancePlan}) => {
  const total = Number.isSafeInteger(data?.count) ? data.count : 0;
  let done = 0;
  const send = (message: BalanceMessage) => self.postMessage(message);
  try {
    const batch = balanceBatch(data);
    let last = performance.now();
    while (done < total) {
      batch.run();
      done++;
      const now = performance.now();
      if (done < total && now - last >= 60) {
        send({done, total});
        last = now;
      }
    }
    send({done, total, result: batch.summary()});
  } catch (e) {
    send({done, total, error: e instanceof Error ? e.message : String(e)});
  }
};
