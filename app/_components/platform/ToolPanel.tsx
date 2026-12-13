'use client';
import { useState, useEffect, useRef } from 'react';
import { useSession } from './Session';
import { SchemaFields } from './SchemaFields';
import { FilePreview } from './FilePreview';
import { Results } from './Results';
import { PageOrganizer } from './PageOrganizer';
import { FormDesigner } from './FormDesigner';
import { runJob, runConcurrentQueue } from '@/lib/platform/jobs';
import { matchesType } from '@/lib/platform/registry';
import { loadBusinessProfile } from '@/lib/platform/business-profile';
import {
  settingsFor,
  type ToolDefinition,
  type Settings,
  type EngineOutput,
  type Progress,
} from '@/lib/platform/types';

function initialSettingsWithProfile(tool: ToolDefinition): Settings {
  const base = settingsFor(tool);
  const profile = loadBusinessProfile();
  if (tool.id === 'pdf-cover-sheet') {
    if (profile.companyName && !base.preparedBy) base.preparedBy = profile.companyName;
    if (!base.date) base.date = new Date().toLocaleDateString('en-CA');
  } else if (tool.id === 'pdf-quote-po') {
    if (profile.companyName) base.fromName = profile.companyName;
    if (profile.companyAddress || profile.contactEmail) {
      base.fromDetails = [profile.companyAddress, profile.contactEmail].filter(Boolean).join('\n');
    }
    if (profile.defaultCurrency) base.currency = profile.defaultCurrency;
    if (profile.defaultTaxRate) base.taxRate = profile.defaultTaxRate;
    if (!base.issueDate) base.issueDate = new Date().toLocaleDateString('en-CA');
  } else if (tool.id === 'pdf-header-footer' && profile.defaultFooter) {
    if ('footerCenter' in base) base.footerCenter = profile.defaultFooter;
  } else if (tool.id === 'bates' && profile.defaultBatesPrefix) {
    if ('prefix' in base) base.prefix = profile.defaultBatesPrefix;
  }
  return base;
}

type QueueItem = {
  id: string;
  name: string;
  status: string;
  elapsedMs?: number;
  deltaLabel?: string;
};

export function ToolPanel({ tool }: { tool: ToolDefinition }) {
  const session = useSession(),
    [settings, setSettings] = useState<Settings>(() => initialSettingsWithProfile(tool)),
    [outputs, setOutputs] = useState<EngineOutput[]>([]),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(''),
    [progress, setProgress] = useState<Progress>({ stage: '' }),
    [queue, setQueue] = useState<QueueItem[]>([]);
  const abort = useRef<AbortController | null>(null);

  useEffect(() => {
    setSettings(initialSettingsWithProfile(tool));
    setOutputs([]);
    setError('');
    setQueue([]);
    return () => abort.current?.abort();
  }, [tool]);

  useEffect(() => {
    const clear = () => {
      abort.current?.abort();
      setOutputs([]);
      setQueue([]);
      setProgress({ stage: '' });
      setSettings(initialSettingsWithProfile(tool));
    };
    window.addEventListener('privatepdf-clear', clear);
    return () => window.removeEventListener('privatepdf-clear', clear);
  }, [tool]);

  const files = session.entries.filter(
    (e) => e.selected && matchesType(e.file.type, tool.inputTypes),
  );

  async function run(onlyFailed = false) {
    if (busy) return;
    if (tool.singleFileOnly && files.length !== 1) {
      setError('Select exactly one PDF in the tray.');
      return;
    }
    setBusy(true);
    setError('');
    if (!onlyFailed) setOutputs([]);
    const controller = new AbortController();
    abort.current = controller;
    const chosen = onlyFailed
      ? files.filter((f) => queue.some((q) => q.id === f.id && q.status.startsWith('Failed')))
      : files;
    setQueue(chosen.map((f) => ({ id: f.id, name: f.file.name, status: 'Queued' })));

    const group = [
      'zip',
      'duplicates',
      'rename',
      'csv-merge',
      'interleave',
      'add-image',
      'form-export',
    ].includes(tool.operation);

    const groups = tool.noInputRequired ? [[]] : group ? [chosen] : chosen.map((f) => [f]);
    const concurrency = tool.workerSupported && !group && !tool.noInputRequired ? 3 : 1;
    const resultsByIndex: EngineOutput[][] = Array.from({ length: groups.length }, () => []);
    let completedCount = 0;

    try {
      await runConcurrentQueue(groups, concurrency, controller.signal, async (batch, idx) => {
        if (controller.signal.aborted) return;
        const started = performance.now();
        setQueue((p) =>
          p.map((q) => (batch.some((e) => e.id === q.id) ? { ...q, status: 'Processing' } : q)),
        );
        try {
          const inputs = await Promise.all(
            batch.map(async (f) => ({
              name: f.file.name,
              bytes: new Uint8Array(await f.file.arrayBuffer()),
              mime: f.file.type,
            })),
          );
          const inputBytes = inputs.reduce((s, f) => s + f.bytes.length, 0);
          const result = await runJob(tool.id, inputs, settings, {
            signal: controller.signal,
            progress: (p) => {
              if (concurrency === 1) setProgress(p);
            },
          });
          if (controller.signal.aborted) return;

          const elapsedMs = Math.round(performance.now() - started);
          const outputBytes = result.reduce((s, o) => s + o.bytes.length, 0);
          let deltaLabel = '';
          if (inputBytes > 0 && outputBytes > 0 && batch.length === 1 && result.length === 1) {
            const pct = Math.round(((outputBytes - inputBytes) / inputBytes) * 100);
            if (pct <= -1) deltaLabel = `${pct}% smaller`;
          }

          resultsByIndex[idx] = result;
          completedCount += 1;
          setOutputs(resultsByIndex.flat());
          setProgress({
            stage: `Processed ${completedCount} of ${groups.length}`,
            completed: completedCount,
            total: groups.length,
          });
          setQueue((p) =>
            p.map((q) =>
              batch.some((e) => e.id === q.id)
                ? { ...q, status: 'Completed', elapsedMs, deltaLabel }
                : q,
            ),
          );
        } catch (e) {
          const cancelled = controller.signal.aborted;
          setQueue((p) =>
            p.map((q) =>
              batch.some((e) => e.id === q.id)
                ? {
                    ...q,
                    status: cancelled
                      ? 'Cancelled'
                      : `Failed: ${e instanceof Error ? e.message : 'Processing failed'}`,
                  }
                : q,
            ),
          );
          if (group || tool.noInputRequired) throw e;
        }
      });

      const finalOutputs = resultsByIndex.flat();
      setProgress({
        stage: controller.signal.aborted
          ? 'Job cancelled. Completed results remain available.'
          : `${finalOutputs.length} result${finalOutputs.length === 1 ? '' : 's'} ready.`,
      });
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Job failed.');
    } finally {
      setBusy(false);
      abort.current = null;
      setQueue((p) =>
        p.map((q) =>
          q.status === 'Queued' || q.status === 'Processing' ? { ...q, status: 'Cancelled' } : q,
        ),
      );
    }
  }

  return (
    <div className="editor-layout">
      <section className="editor-panel">
        <p className="caption">
          {tool.noInputRequired ? 'Create a document without an input file. ' : ''}
          {files.length} compatible selected file{files.length === 1 ? '' : 's'} ·{' '}
          {tool.estimatedMemory}. Use the tray to change your selection.
        </p>
        <fieldset disabled={busy}>
          {tool.operation === 'organize' && (
            <PageOrganizer
              file={files.length === 1 ? files[0].file : undefined}
              value={settings}
              onChange={setSettings}
            />
          )}
          {tool.operation === 'create-form' && (
            <FormDesigner value={settings} onChange={setSettings} />
          )}
          <SchemaFields
            schema={tool.optionsSchema.filter((o) => !['layout', 'fields'].includes(o.key))}
            value={settings}
            onChange={setSettings}
          />
          <div className="sticky-action-bar">
            <button
              className="primary run-button"
              disabled={
                busy ||
                (!tool.noInputRequired && !files.length) ||
                (tool.singleFileOnly && files.length !== 1) ||
                (tool.operation === 'organize' && settings.layout === '[]') ||
                (tool.operation === 'create-form' && settings.fields === '[]')
              }
              onClick={() => run()}
            >
              {busy ? 'Processing…' : tool.noInputRequired ? 'Generate document' : 'Process files'}
            </button>
            {busy && (
              <button type="button" className="secondary" onClick={() => abort.current?.abort()}>
                Cancel job
              </button>
            )}
          </div>
        </fieldset>
        <p role="status" className="status-line">
          {progress.stage}
        </p>
        {progress.total !== undefined && progress.completed !== undefined && (
          <progress
            aria-label="Job progress"
            max={progress.total || 1}
            value={progress.completed}
          />
        )}
        {error && (
          <p className="error" role="alert">
            {error}
          </p>
        )}
        {queue.length > 0 && (
          <details open className="batch-ledger">
            <summary>Batch ledger ({queue.length})</summary>
            <ul className="job-queue">
              {queue.map((q) => {
                const tone =
                  q.status === 'Completed'
                    ? 'status-done'
                    : q.status.startsWith('Failed')
                      ? 'status-failed'
                      : 'status-active';
                return (
                  <li key={q.id}>
                    <span className="queue-name">{q.name}</span>
                    <span className="queue-meta tabular-nums">
                      {q.deltaLabel && <span className="delta-pill">{q.deltaLabel}</span>}
                      {q.elapsedMs !== undefined && <small>{q.elapsedMs} ms</small>}
                      <strong className={`status-pill ${tone}`}>{q.status}</strong>
                    </span>
                  </li>
                );
              })}
            </ul>
            {!busy && queue.some((q) => q.status.startsWith('Failed')) && (
              <button className="secondary" onClick={() => run(true)}>
                Retry failed files
              </button>
            )}
          </details>
        )}
        <Results outputs={outputs} />
      </section>
      <FilePreview
        file={files.find((f) => f.file.type === 'application/pdf')?.file ?? files[0]?.file}
      />
    </div>
  );
}
