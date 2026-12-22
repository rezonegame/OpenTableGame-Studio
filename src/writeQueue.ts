// One tail per document. A new group joins only the queues it touches;
// independent drafts can continue while a large IndexedDB write is pending.
export function writeQueue() {
  const tails = new Map<string, Promise<unknown>>();
  function enqueue<T>(ids: readonly string[], write: () => Promise<T>): Promise<T> {
    const keys = new Set(ids);
    if (keys.size !== ids.length) return Promise.reject(Error("草稿标识重复"));
    if (!keys.size) return Promise.reject(Error("缺少草稿标识"));
    const predecessors = new Set([...keys].map(id => tails.get(id)));
    // An explicit retry must be allowed even after a previous rejection.
    const job = Promise.allSettled(predecessors).then(write);
    for (const id of keys) tails.set(id, job);
    const release = () => {
      for (const id of keys) if (tails.get(id) === job) tails.delete(id);
    };
    job.then(release, release);
    return job;
  }
  async function flush() {
    // Never exit on the first rejection while another document is still
    // saving. Include writes submitted while waiting for the initial batch.
    let failed: PromiseRejectedResult | undefined;
    while (tails.size) {
      const results = await Promise.allSettled(new Set(tails.values()));
      failed ??= results.find(result => result.status === "rejected");
    }
    if (failed) throw failed.reason;
  }
  return { enqueue, flush };
}
