'use client';
import { useEffect, useRef, useState } from 'react';
import { useSession } from './Session';
import { SchemaFields } from './SchemaFields';
import { Results } from './Results';
import { productionTools, toolById } from '@/lib/platform/registry';
import { runJob } from '@/lib/platform/jobs';
import { workflowPresets, presetSteps } from '@/lib/platform/workflow-presets';
import {
  settingsFor,
  type WorkflowStep,
  type SavedWorkflow,
  type EngineOutput,
  type EngineInput,
} from '@/lib/platform/types';

const candidates = productionTools.filter((t) => t.pipelineSupported);

export function WorkflowPanel({ initialPresetId }: { initialPresetId?: string }) {
  const session = useSession(),
    [steps, setSteps] = useState<WorkflowStep[]>(() =>
      initialPresetId ? presetSteps(initialPresetId) : [],
    ),
    [saved, setSaved] = useState<SavedWorkflow[]>([]),
    [name, setName] = useState(() =>
      initialPresetId
        ? workflowPresets.find((p) => p.id === initialPresetId)?.name || 'My workflow'
        : 'My workflow',
    ),
    [next, setNext] = useState(candidates[0].id),
    [outputs, setOutputs] = useState<EngineOutput[]>([]),
    [busy, setBusy] = useState(false),
    [status, setStatus] = useState(''),
    [error, setError] = useState('');
  const [preset, setPreset] = useState(initialPresetId || workflowPresets[0].id);
  const abort = useRef<AbortController | null>(null),
    drag = useRef<number | null>(null),
    importInput = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (initialPresetId) {
      try {
        setPreset(initialPresetId);
        setSteps(presetSteps(initialPresetId));
        setName(workflowPresets.find((p) => p.id === initialPresetId)?.name || 'My workflow');
        setError('');
      } catch {}
    }
  }, [initialPresetId]);

  useEffect(() => {
    try {
      const data = JSON.parse(localStorage.getItem('privatepdf-workflows') || '[]');
      if (Array.isArray(data))
        setSaved(
          data
            .filter(
              (w) =>
                typeof w.name === 'string' &&
                Array.isArray(w.steps) &&
                w.steps.every((s: WorkflowStep) => toolById(s.toolId)?.pipelineSupported),
            )
            .slice(0, 50),
        );
    } catch {}
    return () => abort.current?.abort();
  }, []);

  const persist = (value: SavedWorkflow[]) => {
    try {
      localStorage.setItem('privatepdf-workflows', JSON.stringify(value));
      setSaved(value);
    } catch {
      setError('Browser storage is unavailable. Your workflow remains open for this session.');
    }
  };

  useEffect(() => {
    const clear = () => {
      abort.current?.abort();
      setOutputs([]);
      setStatus('');
    };
    window.addEventListener('privatepdf-clear', clear);
    return () => window.removeEventListener('privatepdf-clear', clear);
  }, []);

  function move(index: number, to: number) {
    setSteps((p) => {
      if (to < 0 || to >= p.length) return p;
      const n = [...p],
        [item] = n.splice(index, 1);
      n.splice(to, 0, item);
      return n;
    });
  }

  function exportRecipe() {
    if (!steps.length) return;
    const payload = {
      schema: 'privatepdf-workflow-v1',
      name: name.trim() || 'Business workflow',
      steps: steps.map((s) => ({ toolId: s.toolId, settings: s.settings })),
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${(name.trim() || 'workflow').toLowerCase().replace(/[^a-z0-9]+/g, '-')}.privatepdf.json`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    setStatus('Workflow recipe exported as JSON (settings only, no document data).');
  }

  async function importRecipe(file: File | undefined) {
    if (!file) return;
    try {
      const parsed = JSON.parse(await file.text()) as {
        name?: string;
        steps?: { toolId: string; settings?: Record<string, string | number | boolean> }[];
      };
      if (!Array.isArray(parsed.steps) || !parsed.steps.length)
        throw new Error('Recipe file does not contain any workflow steps.');
      const imported: WorkflowStep[] = parsed.steps.slice(0, 20).map((s) => {
        const tool = toolById(s.toolId);
        if (!tool?.pipelineSupported)
          throw new Error(`Unsupported or unavailable tool in recipe: ${s.toolId}`);
        return {
          id: crypto.randomUUID(),
          toolId: tool.id,
          settings: { ...settingsFor(tool), ...(s.settings || {}) },
        };
      });
      setName(typeof parsed.name === 'string' && parsed.name.trim() ? parsed.name.trim() : 'Imported workflow');
      setSteps(imported);
      setError('');
      setStatus(`Imported "${parsed.name || file.name}" with ${imported.length} step(s).`);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Unable to import workflow JSON.');
    }
  }

  async function run() {
    setBusy(true);
    setError('');
    setOutputs([]);
    const controller = new AbortController();
    abort.current = controller;
    try {
      const selected = session.entries.filter((e) => e.selected);
      if (selected.reduce((n, e) => n + e.file.size, 0) > 200 * 1048576)
        throw new Error('Select at most 200 MB per workflow.');
      let current: EngineInput[] = await Promise.all(
        selected.map(async (e) => ({
          name: e.file.name,
          bytes: new Uint8Array(await e.file.arrayBuffer()),
          mime: e.file.type,
        })),
      );
      for (let i = 0; i < steps.length; i++) {
        if (controller.signal.aborted) throw new DOMException('Workflow cancelled.', 'AbortError');
        const step = steps[i];
        setStatus(`Step ${i + 1}/${steps.length}: ${toolById(step.toolId)?.name}`);
        current = await runJob(step.toolId, current, step.settings, {
          signal: controller.signal,
          progress: (p) => setStatus(`Step ${i + 1}/${steps.length}: ${p.stage}`),
        });
        setOutputs(current as EngineOutput[]);
      }
      setStatus('Workflow complete. Review the final results.');
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Workflow failed.');
      setStatus('Last completed step remains available.');
    } finally {
      setBusy(false);
      abort.current = null;
    }
  }

  return (
    <section className="workspace-drawer" aria-label="Workflow builder">
      <h2>Reusable business workflow</h2>
      <p>
        Selected files flow through each step in memory. Export settings-only JSON recipes to share
        standard operating procedures across your team—document bytes are never saved.
      </p>
      <fieldset disabled={busy}>
        <div className="workflow-toolbar">
          <label className="field">
            Start from a preset
            <select value={preset} onChange={(e) => setPreset(e.target.value)}>
              {workflowPresets.map((p) => (
                <option key={p.id} value={p.id}>
                  [{p.category}] {p.name}
                </option>
              ))}
            </select>
            <small>{workflowPresets.find((p) => p.id === preset)?.description}</small>
          </label>
          <button
            className="secondary"
            onClick={() => {
              setSteps(presetSteps(preset));
              setName(workflowPresets.find((p) => p.id === preset)!.name);
              setError('');
            }}
          >
            Load preset
          </button>
        </div>
        <label className="field">
          Workflow name
          <input value={name} onChange={(e) => setName(e.target.value)} />
        </label>
        <div className="workflow-toolbar">
          <label className="field">
            Add operation
            <select value={next} onChange={(e) => setNext(e.target.value)}>
              {candidates.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.name} ({t.category})
                </option>
              ))}
            </select>
          </label>
          <button
            className="secondary"
            disabled={steps.length >= 20}
            onClick={() => {
              const t = toolById(next)!;
              setSteps((p) => [
                ...p,
                { id: crypto.randomUUID(), toolId: t.id, settings: settingsFor(t) },
              ]);
            }}
          >
            Add step
          </button>
        </div>
        <ol className="workflow-steps">
          {steps.map((s, i) => {
            const t = toolById(s.toolId)!;
            return (
              <li
                key={s.id}
                draggable
                onDragStart={() => {
                  drag.current = i;
                }}
                onDragOver={(e) => e.preventDefault()}
                onDrop={(e) => {
                  e.preventDefault();
                  if (drag.current !== null) move(drag.current, i);
                  drag.current = null;
                }}
              >
                <div className="step-title">
                  <strong>
                    {i + 1}. {t.name}
                  </strong>
                  <div className="tray-actions">
                    <button
                      className="text-button"
                      aria-label={`Move step ${i + 1} up`}
                      disabled={i === 0}
                      onClick={() => move(i, i - 1)}
                    >
                      ↑
                    </button>
                    <button
                      className="text-button"
                      aria-label={`Move step ${i + 1} down`}
                      disabled={i === steps.length - 1}
                      onClick={() => move(i, i + 1)}
                    >
                      ↓
                    </button>
                    <button
                      className="text-button"
                      aria-label={`Remove step ${i + 1}`}
                      onClick={() => setSteps((p) => p.filter((x) => x.id !== s.id))}
                    >
                      Remove
                    </button>
                  </div>
                </div>
                <SchemaFields
                  schema={t.optionsSchema}
                  value={s.settings}
                  onChange={(settings) =>
                    setSteps((p) => p.map((x) => (x.id === s.id ? { ...x, settings } : x)))
                  }
                />
              </li>
            );
          })}
        </ol>
        <div className="workflow-toolbar">
          <button
            className="primary"
            disabled={!steps.length || !session.entries.some((e) => e.selected)}
            onClick={run}
          >
            Run workflow
          </button>
          <button
            className="secondary"
            disabled={!steps.length || !name.trim()}
            onClick={() =>
              persist(
                [
                  ...saved.filter((w) => w.name !== name),
                  { id: crypto.randomUUID(), name, steps },
                ].slice(-50),
              )
            }
          >
            Save locally
          </button>
          <button className="text-button" disabled={!steps.length} onClick={exportRecipe}>
            Export JSON
          </button>
          <button className="text-button" onClick={() => importInput.current?.click()}>
            Import JSON
          </button>
          <input
            ref={importInput}
            type="file"
            accept="application/json,.json"
            hidden
            onChange={(e) => {
              void importRecipe(e.target.files?.[0]);
              e.target.value = '';
            }}
          />
        </div>
      </fieldset>
      {busy && (
        <button className="secondary" onClick={() => abort.current?.abort()}>
          Cancel workflow
        </button>
      )}
      <p role="status">{status}</p>
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
      {saved.length > 0 && (
        <div className="saved-workflows">
          <h3>Saved workflows</h3>
          {saved.map((w) => (
            <div key={w.id}>
              <button
                className="secondary"
                disabled={busy}
                onClick={() => {
                  setName(w.name);
                  setSteps(w.steps);
                }}
              >
                {w.name} · {w.steps.length} steps
              </button>
              <button
                className="text-button"
                disabled={busy}
                aria-label={`Delete ${w.name}`}
                onClick={() => persist(saved.filter((s) => s.id !== w.id))}
              >
                Delete
              </button>
            </div>
          ))}
        </div>
      )}
      <Results outputs={outputs} />
    </section>
  );
}
