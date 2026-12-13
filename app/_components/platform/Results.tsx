'use client';
import { useEffect, useState, useRef } from 'react';
import { useSession } from './Session';
import type { EngineOutput } from '@/lib/platform/types';
import { byteSize } from '@/lib/engines/detection';
import { runJob } from '@/lib/platform/jobs';

export function Results({ outputs }: { outputs: EngineOutput[] }) {
  const session = useSession();
  const [urls, setUrls] = useState<string[]>([]);
  const urlCache = useRef(new Map<EngineOutput, string>());
  const [zipBusy, setZipBusy] = useState(false),
    [zipError, setZipError] = useState('');
  const controller = useRef<AbortController | null>(null);

  useEffect(() => {
    const clear = () => controller.current?.abort();
    window.addEventListener('privatepdf-clear', clear);
    return () => {
      window.removeEventListener('privatepdf-clear', clear);
      clear();
    };
  }, []);

  async function downloadAll() {
    setZipBusy(true);
    setZipError('');
    const abort = new AbortController();
    controller.current = abort;
    try {
      const [zip] = await runJob(
        'zip-create',
        outputs,
        {},
        { signal: abort.signal, progress: () => {} },
      );
      const url = URL.createObjectURL(new Blob([zip.bytes as BlobPart], { type: zip.mime }));
      const link = document.createElement('a');
      link.href = url;
      link.download = zip.name;
      link.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch (e) {
      setZipError(e instanceof Error ? e.message : 'ZIP export failed.');
    } finally {
      setZipBusy(false);
      controller.current = null;
    }
  }

  useEffect(() => {
    const retained = new Set(outputs);
    for (const [output, url] of urlCache.current)
      if (!retained.has(output)) {
        URL.revokeObjectURL(url);
        urlCache.current.delete(output);
      }
    const next = outputs.map((o) => {
      let url = urlCache.current.get(o);
      if (!url) {
        url = URL.createObjectURL(new Blob([o.bytes as BlobPart], { type: o.mime }));
        urlCache.current.set(o, url);
      }
      return url;
    });
    setUrls(next);
  }, [outputs]);

  useEffect(
    () => () => {
      for (const url of urlCache.current.values()) URL.revokeObjectURL(url);
      urlCache.current.clear();
    },
    [],
  );

  if (!outputs.length) return null;

  const totalBytes = outputs.reduce((sum, o) => sum + o.bytes.length, 0);

  return (
    <section className="results">
      <div className="step-title">
        <div>
          <h2>Review &amp; export</h2>
          <small className="tabular-nums">
            {outputs.length} file{outputs.length === 1 ? '' : 's'} · {byteSize(totalBytes)} total
          </small>
        </div>
        <div className="tray-actions">
          {outputs.length > 1 && (
            <button className="secondary" disabled={zipBusy} onClick={downloadAll}>
              {zipBusy ? 'Creating ZIP…' : 'Download all ZIP'}
            </button>
          )}
          <button
            className="primary"
            onClick={() =>
              session.useOutputs(
                outputs,
                session.entries.filter((e) => e.selected).map((e) => e.id),
              )
            }
          >
            Continue with results
          </button>
        </div>
      </div>
      {zipError && (
        <p className="error" role="alert">
          {zipError}
        </p>
      )}
      {outputs.map((o, i) => (
        <div className="result" key={i}>
          <div className="result-row">
            <div>
              <strong>{o.name}</strong>
              <small className="tabular-nums">
                {o.mime} · {byteSize(o.bytes.length)}
              </small>
            </div>
            <a className="secondary" href={urls[i]} download={o.name}>
              Download
            </a>
          </div>
          {o.summary && (
            <details>
              <summary>View result details</summary>
              <pre>{o.summary.slice(0, 50000)}</pre>
            </details>
          )}
        </div>
      ))}
    </section>
  );
}
