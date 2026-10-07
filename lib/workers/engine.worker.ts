import { executeEngine } from '../platform/dispatch';
import type { EngineInput, Settings } from '../platform/types';
self.onmessage = async (
  event: MessageEvent<{ id: string; inputs: EngineInput[]; settings: Settings }>,
) => {
  try {
    const output = await executeEngine(event.data.id, event.data.inputs, event.data.settings, {
      progress: (progress) => self.postMessage({ type: 'progress', progress }),
    });
    self.postMessage(
      { type: 'complete', output },
      { transfer: output.map((f) => f.bytes.buffer as ArrayBuffer) },
    );
  } catch (e) {
    self.postMessage({
      type: 'error',
      message: e instanceof Error ? e.message : 'Processing failed.',
    });
  }
};
