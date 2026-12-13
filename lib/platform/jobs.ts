import { toolById } from './registry';
import type { EngineInput, EngineOutput, Settings, EngineContext } from './types';

type PoolEntry = {
  worker: Worker;
  busy: boolean;
};

const MAX_POOL_SIZE = 4;
const pool: PoolEntry[] = [];

function getPoolLimit(): number {
  if (typeof navigator === 'undefined') return 2;
  const cores = navigator.hardwareConcurrency || 2;
  return Math.max(1, Math.min(cores, MAX_POOL_SIZE));
}

function acquireWorker(): PoolEntry {
  const idle = pool.find((entry) => !entry.busy);
  if (idle) {
    idle.busy = true;
    return idle;
  }
  const worker = new Worker(new URL('../workers/engine.worker.ts', import.meta.url), {
    type: 'module',
  });
  const entry: PoolEntry = { worker, busy: true };
  if (pool.length < getPoolLimit()) pool.push(entry);
  return entry;
}

function releaseWorker(entry: PoolEntry, discard = false): void {
  entry.worker.onmessage = null;
  entry.worker.onerror = null;
  const idx = pool.indexOf(entry);
  if (discard || idx === -1) {
    if (idx !== -1) pool.splice(idx, 1);
    entry.worker.terminate();
  } else {
    entry.busy = false;
  }
}

export function disposeWorkerPool(): void {
  while (pool.length) {
    const entry = pool.pop();
    entry?.worker.terminate();
  }
}

export async function runJob(
  id: string,
  inputs: EngineInput[],
  settings: Settings,
  ctx: EngineContext,
): Promise<EngineOutput[]> {
  if (ctx.signal?.aborted) throw new DOMException('Job cancelled.', 'AbortError');
  const tool = toolById(id);
  if (!tool) throw new Error('Unknown tool.');
  if (!tool.workerSupported || typeof Worker === 'undefined') {
    const output = await (
      await import('./dispatch')
    ).executeEngine(id, inputs, settings, {
      ...ctx,
      progress: (p) => {
        if (ctx.signal?.aborted) throw new DOMException('Job cancelled.', 'AbortError');
        ctx.progress(p);
      },
    });
    if (ctx.signal?.aborted) throw new DOMException('Job cancelled.', 'AbortError');
    return output;
  }

  return new Promise((resolve, reject) => {
    const entry = acquireWorker();
    const { worker } = entry;
    let settled = false;

    const finish = (discard: boolean) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      ctx.signal?.removeEventListener('abort', cancel);
      releaseWorker(entry, discard);
    };

    const cancel = () => {
      finish(true);
      reject(new DOMException('Job cancelled.', 'AbortError'));
    };

    const timer = setTimeout(() => {
      finish(true);
      reject(new Error('Job exceeded five minutes. Try smaller files or fewer pages.'));
    }, 300000);

    worker.onmessage = (event) => {
      if (event.data.type === 'progress') ctx.progress(event.data.progress);
      else if (event.data.type === 'complete') {
        finish(false);
        resolve(event.data.output);
      } else {
        finish(false);
        reject(new Error(event.data.message));
      }
    };

    worker.onerror = () => {
      finish(true);
      reject(new Error('Local worker failed. Reload the application and retry the job.'));
    };

    ctx.signal?.addEventListener('abort', cancel, { once: true });
    // Copy only if multiple inputs share the same underlying ArrayBuffer to avoid detached-buffer errors.
    const seenBuffers = new Set<ArrayBufferLike>();
    const transferred = inputs.map((f) => {
      const isWholeBuffer =
        f.bytes.byteOffset === 0 && f.bytes.byteLength === f.bytes.buffer.byteLength;
      const needsCopy = !isWholeBuffer || seenBuffers.has(f.bytes.buffer);
      const bytes = needsCopy ? f.bytes.slice() : f.bytes;
      seenBuffers.add(bytes.buffer);
      return { ...f, bytes };
    });

    worker.postMessage(
      { id, inputs: transferred, settings },
      transferred.map((f) => f.bytes.buffer),
    );
  });
}

export async function runConcurrentQueue<T>(
  items: T[],
  concurrency: number,
  signal: AbortSignal | undefined,
  workerFn: (item: T, index: number) => Promise<void>,
): Promise<void> {
  const limit = Math.max(1, Math.min(concurrency, items.length || 1));
  let cursor = 0;

  const runners = Array.from({ length: limit }, async () => {
    while (cursor < items.length) {
      if (signal?.aborted) break;
      const index = cursor++;
      await workerFn(items[index], index);
    }
  });

  await Promise.all(runners);
}
