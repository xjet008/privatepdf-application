import {
  outputName,
  checkCancelled,
  type EngineInput,
  type EngineOutput,
  type Settings,
  type EngineContext,
} from '../platform/types';
export function encodeWav(channels: Float32Array[], rate: number): Uint8Array {
  const count = channels[0]?.length || 0;
  if (!count || channels.some((c) => c.length !== count) || channels.length > 2)
    throw new Error('WAV export supports one or two nonempty channels.');
  const bytes = new Uint8Array(44 + count * channels.length * 2),
    v = new DataView(bytes.buffer);
  const str = (p: number, s: string) => {
    for (let i = 0; i < s.length; i++) v.setUint8(p + i, s.charCodeAt(i));
  };
  str(0, 'RIFF');
  v.setUint32(4, bytes.length - 8, true);
  str(8, 'WAVE');
  str(12, 'fmt ');
  v.setUint32(16, 16, true);
  v.setUint16(20, 1, true);
  v.setUint16(22, channels.length, true);
  v.setUint32(24, rate, true);
  v.setUint32(28, rate * channels.length * 2, true);
  v.setUint16(32, channels.length * 2, true);
  v.setUint16(34, 16, true);
  str(36, 'data');
  v.setUint32(40, bytes.length - 44, true);
  let at = 44;
  for (let i = 0; i < count; i++)
    for (const c of channels) {
      const sample = Math.max(-1, Math.min(1, c[i]));
      v.setInt16(at, Math.round(sample * (sample < 0 ? 32768 : 32767)), true);
      at += 2;
    }
  return bytes;
}
function event(target: HTMLMediaElement, name: string, signal?: AbortSignal) {
  return new Promise<void>((resolve, reject) => {
    const clean = () => {
      target.removeEventListener(name, done);
      target.removeEventListener('error', bad);
      signal?.removeEventListener('abort', cancel);
      clearTimeout(timer);
    };
    const done = () => {
        clean();
        resolve();
      },
      bad = () => {
        clean();
        reject(
          new Error('The browser cannot decode this media. Try a compatible codec or local file.'),
        );
      },
      cancel = () => {
        clean();
        reject(new DOMException('Job cancelled.', 'AbortError'));
      };
    const timer = setTimeout(() => {
      clean();
      reject(new Error('Media decoding timed out.'));
    }, 30000);
    target.addEventListener(name, done, { once: true });
    target.addEventListener('error', bad, { once: true });
    signal?.addEventListener('abort', cancel, { once: true });
    if (signal?.aborted) cancel();
  });
}
export async function processMedia(
  operation: string,
  inputs: EngineInput[],
  o: Settings,
  ctx: EngineContext,
): Promise<EngineOutput[]> {
  const out: EngineOutput[] = [];
  for (const f of inputs) {
    checkCancelled(ctx);
    ctx.progress({ stage: `Decoding ${f.name}` });
    if (operation === 'video-frame') {
      const video = document.createElement('video'),
        url = URL.createObjectURL(new Blob([Uint8Array.from(f.bytes).buffer], { type: f.mime }));
      try {
        video.preload = 'auto';
        video.muted = true;
        const ready = event(video, 'loadeddata', ctx.signal);
        video.src = url;
        await ready;
        const seconds = Number(o.seconds || 0);
        if (!Number.isFinite(seconds) || seconds < 0 || seconds > video.duration)
          throw new Error('Frame time must be within the video duration.');
        if (seconds > 0) {
          const seek = event(video, 'seeked', ctx.signal);
          video.currentTime = seconds;
          await seek;
        }
        if (video.videoWidth * video.videoHeight > 24_000_000)
          throw new Error('Frame exceeds 24 megapixels.');
        const canvas = document.createElement('canvas');
        canvas.width = video.videoWidth;
        canvas.height = video.videoHeight;
        canvas.getContext('2d')!.drawImage(video, 0, 0);
        const blob = await new Promise<Blob>((resolve, reject) =>
          canvas.toBlob(
            (b) => (b ? resolve(b) : reject(new Error('Frame export failed.'))),
            'image/png',
          ),
        );
        canvas.width = canvas.height = 1;
        out.push({
          name: outputName(f.name, 'frame', 'png'),
          bytes: new Uint8Array(await blob.arrayBuffer()),
          mime: 'image/png',
          summary: `Frame at ${seconds}s of ${video.duration.toFixed(2)}s.`,
        });
      } finally {
        video.removeAttribute('src');
        video.load();
        URL.revokeObjectURL(url);
      }
      continue;
    }
    if (f.bytes.length > 30 * 1048576)
      throw new Error('Audio input limit is 30 MB; decoded duration limit is 10 minutes.');
    const audio = new AudioContext();
    try {
      const decoded = await audio.decodeAudioData(Uint8Array.from(f.bytes).buffer);
      checkCancelled(ctx);
      if (decoded.duration > 600 || decoded.numberOfChannels > 2)
        throw new Error('Use audio up to 10 minutes and two channels.');
      let start = 0,
        end = decoded.length;
      if (operation === 'audio-trim') {
        start = Math.floor(Number(o.startSeconds || 0) * decoded.sampleRate);
        end = Number(o.endSeconds) ? Math.floor(Number(o.endSeconds) * decoded.sampleRate) : end;
        if (start < 0 || end > decoded.length || start >= end)
          throw new Error('Choose a nonempty interval within the audio duration.');
      }
      const channels = Array.from({ length: decoded.numberOfChannels }, (_, i) =>
        decoded.getChannelData(i).slice(start, end),
      );
      let peak = 0;
      if (o.normalize)
        for (const c of channels) for (const value of c) peak = Math.max(peak, Math.abs(value));
      const gain =
        operation === 'audio-volume'
          ? (Number(o.gain ?? 100) / 100) * (o.normalize && peak ? 0.98 / peak : 1)
          : 1;
      for (const c of channels)
        for (let i = 0; i < c.length; i++) {
          const fadeIn = Number(o.fadeIn || 0) * decoded.sampleRate,
            fadeOut = Number(o.fadeOut || 0) * decoded.sampleRate;
          c[i] *=
            gain * Math.min(1, fadeIn ? i / fadeIn : 1, fadeOut ? (c.length - 1 - i) / fadeOut : 1);
        }
      out.push({
        name: outputName(f.name, operation, 'wav'),
        bytes: encodeWav(channels, decoded.sampleRate),
        mime: 'audio/wav',
        summary: 'PCM 16-bit WAV. Tags are not copied; output may be larger than compressed input.',
      });
    } finally {
      await audio.close();
    }
  }
  return out;
}
