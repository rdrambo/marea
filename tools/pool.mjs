// Tiny worker pool: run(fnModule, tasks) -> results in order. Each worker imports
// fnModule and calls its default export with a task.
import { Worker } from 'node:worker_threads';
import { cpus } from 'node:os';

const SRC = `
import { parentPort, workerData } from 'node:worker_threads';
const fn = (await import(workerData)).default;
parentPort.on('message', async ({ i, task }) => parentPort.postMessage({ i, out: await fn(task) }));
`;

export async function runPool(modUrl, tasks, n = Math.max(1, cpus().length - 1)) {
  const results = new Array(tasks.length);
  let next = 0;
  const workers = Array.from({ length: Math.min(n, tasks.length) }, () => new Worker(SRC, { eval: true, workerData: modUrl }));
  await Promise.all(workers.map((w) => new Promise((ok, fail) => {
    const feed = () => { if (next >= tasks.length) { w.terminate(); ok(); return; } const i = next++; w.postMessage({ i, task: tasks[i] }); };
    w.on('message', ({ i, out }) => { results[i] = out; feed(); });
    w.on('error', fail);
    feed();
  })));
  return results;
}
