'use client';
import { useState, useEffect, useRef } from 'react';
import { useSession } from './Session';
import { SchemaFields } from './SchemaFields';
import { FilePreview } from './FilePreview';
import { Results } from './Results';
import { PageOrganizer } from './PageOrganizer';
import { FormDesigner } from './FormDesigner';
import { runJob } from '@/lib/platform/jobs';
import { matchesType } from '@/lib/platform/registry';
import {
  settingsFor,
  type ToolDefinition,
  type Settings,
  type EngineOutput,
  type Progress,
} from '@/lib/platform/types';
export function ToolPanel({ tool }: { tool: ToolDefinition }) {
  const session = useSession(),
    [settings, setSettings] = useState<Settings>(() => settingsFor(tool)),
    [outputs, setOutputs] = useState<EngineOutput[]>([]),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(''),
    [progress, setProgress] = useState<Progress>({ stage: '' }),
    [queue, setQueue] = useState<{ id: string; name: string; status: string }[]>([]);
  const abort = useRef<AbortController | null>(null);
  useEffect(() => {
    setSettings(settingsFor(tool));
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
      setSettings(settingsFor(tool));
    };
    window.addEventListener('privatepdf-clear', clear);
    return () => window.removeEventListener('privatepdf-clear', clear);
  }, []);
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
    const completed: EngineOutput[] = [];
    const group = ['zip', 'duplicates', 'rename', 'csv-merge', 'interleave', 'add-image'].includes(
      tool.operation,
    );
    try {
      const groups = tool.noInputRequired ? [[]] : group ? [chosen] : chosen.map((f) => [f]);
      for (const batch of groups) {
        if (controller.signal.aborted) break;
        setQueue((p) =>
          p.map((q) => (batch.some((e) => e.id === q.id) ? { ...q, status: 'Processing' } : q)),
        );
        try {
          const inputs = [];
          for (const f of batch)
            inputs.push({
              name: f.file.name,
              bytes: new Uint8Array(await f.file.arrayBuffer()),
              mime: f.file.type,
            });
          const result = await runJob(tool.id, inputs, settings, {
            signal: controller.signal,
            progress: setProgress,
          });
          if (controller.signal.aborted) break;
          completed.push(...result);
          setOutputs((p) => [...p, ...result]);
          setQueue((p) =>
            p.map((q) => (batch.some((e) => e.id === q.id) ? { ...q, status: 'Completed' } : q)),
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
      }
      setProgress({
        stage: controller.signal.aborted
          ? 'Job cancelled. Completed results remain available.'
          : `${completed.length} result${completed.length === 1 ? '' : 's'} ready.`,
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
            Process files
          </button>
        </fieldset>
        {busy && (
          <button className="secondary" onClick={() => abort.current?.abort()}>
            Cancel job
          </button>
        )}
        <p role="status">{progress.stage}</p>
        {progress.total !== undefined && progress.completed !== undefined && (
          <progress
            aria-label="Job progress"
            max={progress.total || 1}
            value={progress.completed}
          />
        )}{' '}
        {error && (
          <p className="error" role="alert">
            {error}
          </p>
        )}
        {queue.length > 0 && (
          <details open>
            <summary>Batch queue</summary>
            <ul className="job-queue">
              {queue.map((q, i) => (
                <li key={i}>
                  <span>{q.name}</span>
                  <strong>{q.status}</strong>
                </li>
              ))}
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
