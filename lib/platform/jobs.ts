import { toolById } from './registry';
import type { EngineInput, EngineOutput, Settings, EngineContext } from './types';
export async function runJob(
  id: string,
  inputs: EngineInput[],
  settings: Settings,
  ctx: EngineContext,
): Promise<EngineOutput[]> {
  if (ctx.signal?.aborted) throw new DOMException('Job cancelled.', 'AbortError');
  const tool = toolById(id);
  if (!tool) throw new Error('Unknown tool.');
  if (!tool.workerSupported) {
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
    const worker = new Worker(new URL('../workers/engine.worker.ts', import.meta.url), {
      type: 'module',
    });
    const finish = () => {
      clearTimeout(timer);
      worker.terminate();
      ctx.signal?.removeEventListener('abort', cancel);
    };
    const cancel = () => {
      finish();
      reject(new DOMException('Job cancelled.', 'AbortError'));
    };
    const timer = setTimeout(() => {
      finish();
      reject(new Error('Job exceeded five minutes. Try smaller files or fewer pages.'));
    }, 300000);
    worker.onmessage = (event) => {
      if (event.data.type === 'progress') ctx.progress(event.data.progress);
      else if (event.data.type === 'complete') {
        finish();
        resolve(event.data.output);
      } else {
        finish();
        reject(new Error(event.data.message));
      }
    };
    worker.onerror = () => {
      finish();
      reject(new Error('Local worker failed. Reload the application and retry the job.'));
    };
    ctx.signal?.addEventListener('abort', cancel, { once: true });
    const transferred = inputs.map((f) => ({ ...f, bytes: f.bytes.slice() }));
    worker.postMessage(
      { id, inputs: transferred, settings },
      transferred.map((f) => f.bytes.buffer),
    );
  });
}
