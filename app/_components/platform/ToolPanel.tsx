'use client';
import { useState, useEffect, useRef, type ChangeEvent, type CSSProperties } from 'react';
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

const EMBLEM_OPTIONS = [
  { id: 'none', label: 'None' },
  { id: 'monogram-seal', label: 'Monogram Seal' },
  { id: 'crest-shield', label: 'Executive Crest' },
  { id: 'pillar-mark', label: 'Classical Pillar' },
  { id: 'corner-diamond', label: 'Diamond Mark' },
] as const;

function initialsFrom(text: string): string {
  const words = text
    .replace(/[^A-Za-z0-9\s]/g, ' ')
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  if (words.length >= 2) return (words[0][0] + words[1][0]).toUpperCase();
  if (words.length === 1) return words[0].slice(0, 2).toUpperCase();
  return 'PP';
}

function EmblemGlyph({
  preset,
  accent,
  initials,
  size = 28,
}: {
  preset: string;
  accent: string;
  initials: string;
  size?: number;
}) {
  const brass = '#80643c';
  if (preset === 'monogram-seal') {
    return (
      <svg width={size} height={size} viewBox="0 0 40 40" aria-hidden="true">
        <circle cx="20" cy="20" r="18" fill={accent} fillOpacity="0.12" stroke={accent} strokeWidth="2" />
        <circle cx="20" cy="20" r="14" fill="none" stroke={brass} strokeWidth="1" />
        <text x="20" y="24" textAnchor="middle" fontFamily="Georgia, serif" fontWeight="700" fontSize="13" fill={accent}>
          {initials}
        </text>
      </svg>
    );
  }
  if (preset === 'crest-shield') {
    return (
      <svg width={size} height={size} viewBox="0 0 40 40" aria-hidden="true">
        <rect x="3" y="3" width="34" height="34" fill={accent} />
        <rect x="6.5" y="6.5" width="27" height="27" fill="none" stroke={brass} strokeWidth="1.2" />
        <text x="20" y="24.5" textAnchor="middle" fontFamily="Georgia, serif" fontWeight="700" fontSize="13" fill="#faf8f2">
          {initials}
        </text>
      </svg>
    );
  }
  if (preset === 'pillar-mark') {
    return (
      <svg width={size * 1.45} height={size} viewBox="0 0 58 40" aria-hidden="true">
        <rect x="4" y="5" width="24" height="3" fill={brass} />
        <rect x="4" y="10" width="5.5" height="20" fill={accent} />
        <rect x="13" y="10" width="5.5" height="20" fill={accent} />
        <rect x="22" y="10" width="5.5" height="20" fill={accent} />
        <rect x="4" y="32" width="24" height="3" fill={brass} />
        <text x="34" y="25" fontFamily="system-ui, sans-serif" fontWeight="700" fontSize="13" fill={accent}>
          {initials}
        </text>
      </svg>
    );
  }
  if (preset === 'corner-diamond') {
    return (
      <svg width={size} height={size} viewBox="0 0 40 40" aria-hidden="true">
        <polygon points="20,3 37,20 20,37 3,20" fill={accent} fillOpacity="0.12" stroke={accent} strokeWidth="1.8" />
        <text x="20" y="24.5" textAnchor="middle" fontFamily="Georgia, serif" fontWeight="700" fontSize="12" fill={accent}>
          {initials}
        </text>
      </svg>
    );
  }
  return (
    <svg width={size} height={size} viewBox="0 0 40 40" aria-hidden="true">
      <rect x="6" y="6" width="28" height="28" rx="4" fill="none" stroke="currentColor" strokeWidth="1.4" strokeDasharray="3 3" opacity="0.5" />
      <line x1="12" y1="28" x2="28" y2="12" stroke="currentColor" strokeWidth="1.4" opacity="0.5" />
    </svg>
  );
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
    [logoName, setLogoName] = useState(''),
    [progress, setProgress] = useState<Progress>({ stage: '' }),
    [queue, setQueue] = useState<QueueItem[]>([]);
  const abort = useRef<AbortController | null>(null);
  const logoInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    setSettings(initialSettingsWithProfile(tool));
    setOutputs([]);
    setError('');
    setLogoName('');
    setQueue([]);
    return () => abort.current?.abort();
  }, [tool]);

  useEffect(() => {
    const clear = () => {
      abort.current?.abort();
      setOutputs([]);
      setQueue([]);
      setLogoName('');
      setProgress({ stage: '' });
      setSettings(initialSettingsWithProfile(tool));
    };
    window.addEventListener('privatepdf-clear', clear);
    return () => window.removeEventListener('privatepdf-clear', clear);
  }, [tool]);

  const files = session.entries.filter(
    (e) => e.selected && matchesType(e.file.type, tool.inputTypes),
  );

  const isBrandableTool = tool.id === 'pdf-cover-sheet' || tool.id === 'pdf-quote-po';

  function handleLogoUpload(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (!['image/png', 'image/jpeg'].includes(file.type)) {
      setError('Upload a PNG or JPEG logo image.');
      return;
    }
    if (file.size > 2 * 1024 * 1024) {
      setError('Business logo must be 2 MB or smaller.');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      const dataUrl = typeof reader.result === 'string' ? reader.result : '';
      if (!dataUrl) return;
      setError('');
      setLogoName(file.name);
      setSettings((prev) => ({ ...prev, logoDataUrl: dataUrl }));
    };
    reader.onerror = () => setError('Could not read the selected logo image.');
    reader.readAsDataURL(file);
  }

  function clearUploadedLogo() {
    setLogoName('');
    setSettings((prev) => ({ ...prev, logoDataUrl: '' }));
  }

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

  const accentHex = String(settings.accentColor || '#214f40');
  const logoDataUrl = String(settings.logoDataUrl || '');
  const logoPreset = String(settings.logoPreset || 'none');
  const logoPosition = String(settings.logoPosition || 'top-left');
  const logoSize = Number(settings.logoSize || 56);
  const logoOpacity = Number(settings.logoOpacity ?? 1);
  const brandInitials = initialsFrom(
    String(settings.preparedBy || settings.fromName || settings.title || 'PrivatePDF'),
  );
  const logoJustify =
    logoPosition === 'top-center'
      ? 'center'
      : logoPosition === 'top-right'
        ? 'flex-end'
        : 'flex-start';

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

          {isBrandableTool && (
            <div className="logo-studio">
              <div className="logo-studio-head">
                <div>
                  <span className="eyebrow">BRANDING &amp; EMBLEM</span>
                  <strong>Business logo or pre-designed emblem</strong>
                </div>
                <div className="wm-chip-row">
                  {(
                    [
                      ['top-left', 'Left'],
                      ['top-center', 'Center'],
                      ['top-right', 'Right'],
                    ] as const
                  ).map(([pos, label]) => (
                    <button
                      key={pos}
                      type="button"
                      className={`wm-chip${logoPosition === pos ? ' active' : ''}`}
                      onClick={() => setSettings((p) => ({ ...p, logoPosition: pos }))}
                    >
                      {label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="logo-upload-row">
                <input
                  ref={logoInputRef}
                  type="file"
                  accept="image/png,image/jpeg"
                  hidden
                  onChange={handleLogoUpload}
                />
                {logoDataUrl ? (
                  <div className="logo-thumb-box">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={logoDataUrl} alt="Uploaded business logo" />
                    <div className="logo-thumb-meta">
                      <strong>{logoName || 'Custom business logo'}</strong>
                      <small>Stored locally in memory · PNG/JPEG</small>
                    </div>
                    <button
                      type="button"
                      className="secondary"
                      onClick={() => logoInputRef.current?.click()}
                    >
                      Replace
                    </button>
                    <button type="button" className="text-button" onClick={clearUploadedLogo}>
                      Remove
                    </button>
                  </div>
                ) : (
                  <div className="logo-upload-prompt">
                    <button
                      type="button"
                      className="secondary"
                      onClick={() => logoInputRef.current?.click()}
                    >
                      Import business logo (PNG / JPEG)
                    </button>
                    <small>Max 2 MB · Processed 100% locally, or pick a vector emblem below.</small>
                  </div>
                )}
              </div>

              <div className="emblem-grid" role="group" aria-label="Pre-designed business emblems">
                {EMBLEM_OPTIONS.map((item) => {
                  const active = !logoDataUrl && logoPreset === item.id;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      className={`emblem-btn${active ? ' active' : ''}`}
                      onClick={() => {
                        setLogoName('');
                        setSettings((p) => ({ ...p, logoDataUrl: '', logoPreset: item.id }));
                      }}
                    >
                      <EmblemGlyph preset={item.id} accent={accentHex} initials={brandInitials} size={26} />
                      <span>{item.label}</span>
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          <SchemaFields
            schema={tool.optionsSchema.filter((o) => !['layout', 'fields'].includes(o.key))}
            value={settings}
            onChange={setSettings}
          />

          {tool.id === 'pdf-cover-sheet' && (
            <div className="wm-preview-wrap">
              <div className="wm-preview-meta">
                <span className="eyebrow">LIVE COVER SHEET PREVIEW</span>
                <small>
                  {String(settings.pageSize || 'A4')} · {String(settings.frameStyle || 'classic')}
                </small>
              </div>
              <div
                className={`cover-preview-sheet style-${String(settings.frameStyle || 'classic')}`}
                style={{ '--preview-accent': accentHex } as CSSProperties}
              >
                <div className="cover-preview-bar" />
                <div className="cover-preview-body">
                  {(logoDataUrl || logoPreset !== 'none') && (
                    <div
                      className="cover-preview-mark"
                      style={{
                        justifyContent: logoJustify,
                        opacity: logoOpacity,
                        transform: `translate(${Number(settings.logoOffsetX || 0) * 0.35}px, ${Number(settings.logoOffsetY || 0) * 0.35}px)`,
                      }}
                    >
                      {logoDataUrl ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img
                          src={logoDataUrl}
                          alt="Logo preview"
                          style={{ maxHeight: `${Math.round(logoSize * 0.48)}px` }}
                        />
                      ) : (
                        <EmblemGlyph
                          preset={logoPreset}
                          accent={accentHex}
                          initials={brandInitials}
                          size={Math.round(logoSize * 0.52)}
                        />
                      )}
                    </div>
                  )}
                  <div
                    className="cover-preview-titles"
                    style={{ textAlign: settings.titleAlign === 'center' ? 'center' : 'left' }}
                  >
                    <small className="cover-preview-kicker">
                      {String(settings.label || 'DOCUMENT COVER SHEET').toUpperCase()}
                    </small>
                    <strong className="cover-preview-title">
                      {String(settings.title || files[0]?.file.name.replace(/\.pdf$/i, '') || 'Executive Document Title')}
                    </strong>
                    {String(settings.subtitle || '').trim() && (
                      <span className="cover-preview-sub">{String(settings.subtitle)}</span>
                    )}
                  </div>
                  <div className="cover-preview-rule" />
                  <div className="cover-preview-meta">
                    {String(settings.preparedFor || '').trim() && (
                      <div>
                        <span>PREPARED FOR</span>
                        <strong>{String(settings.preparedFor)}</strong>
                      </div>
                    )}
                    {String(settings.preparedBy || '').trim() && (
                      <div>
                        <span>PREPARED BY</span>
                        <strong>{String(settings.preparedBy)}</strong>
                      </div>
                    )}
                    {String(settings.reference || '').trim() && (
                      <div>
                        <span>REFERENCE</span>
                        <strong>{String(settings.reference)}</strong>
                      </div>
                    )}
                    <div>
                      <span>DATE</span>
                      <strong>{String(settings.date || new Date().toLocaleDateString('en-CA'))}</strong>
                    </div>
                  </div>
                  {Boolean(settings.confidential) && (
                    <div className="cover-preview-footer">
                      CONFIDENTIAL — FOR INTENDED BUSINESS RECIPIENT ONLY
                    </div>
                  )}
                </div>
              </div>
            </div>
          )}

          {tool.id === 'pdf-quote-po' && (
            <div className="wm-preview-wrap">
              <div className="wm-preview-meta">
                <span className="eyebrow">LIVE DOCUMENT HEADER PREVIEW</span>
                <small>
                  {String(settings.docType || 'Quote')} · {String(settings.currency || 'USD').toUpperCase()}
                </small>
              </div>
              <div
                className="quote-preview-sheet"
                style={{ '--preview-accent': accentHex } as CSSProperties}
              >
                <div className="quote-preview-bar" />
                {(logoDataUrl || logoPreset !== 'none') && (
                  <div
                    className="cover-preview-mark"
                    style={{ justifyContent: logoJustify, opacity: logoOpacity }}
                  >
                    {logoDataUrl ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img
                        src={logoDataUrl}
                        alt="Logo preview"
                        style={{ maxHeight: `${Math.round(logoSize * 0.44)}px` }}
                      />
                    ) : (
                      <EmblemGlyph
                        preset={logoPreset}
                        accent={accentHex}
                        initials={brandInitials}
                        size={Math.round(logoSize * 0.48)}
                      />
                    )}
                  </div>
                )}
                <div className="quote-preview-top">
                  <strong>{String(settings.docType || 'QUOTE').toUpperCase()}</strong>
                  <span>{String(settings.documentNumber || 'QT-1001')}</span>
                </div>
                <div className="quote-preview-parties">
                  <div>
                    <small>FROM</small>
                    <span>{String(settings.fromName || 'Your Company Name')}</span>
                  </div>
                  <div>
                    <small>TO</small>
                    <span>{String(settings.toName || 'Client / Vendor Name')}</span>
                  </div>
                </div>
              </div>
            </div>
          )}

          {tool.id === 'pdf-stamp' && (
            <div className="wm-preview-wrap">
              <div className="wm-preview-meta">
                <span className="eyebrow">LIVE STAMP PREVIEW</span>
                <small>
                  {String(settings.placement || 'top-right')} · {String(settings.style || 'boxed')} ·{' '}
                  {Number(settings.angle ?? -12)}°
                </small>
              </div>
              <div className="wm-preview-sheet">
                {(() => {
                  const txt =
                    (String(settings.customText || '').trim() || String(settings.stamp || 'APPROVED')) +
                    (settings.reference ? ` · ${String(settings.reference)}` : '');
                  const col = String(settings.color || '#9e2a2b');
                  const op = Number(settings.opacity ?? 0.85);
                  const ang = Number(settings.angle ?? -12);
                  const place = String(settings.placement || 'top-right');
                  const st = String(settings.style || 'boxed');
                  const coords: [number, number][] =
                    place === 'top-left'
                      ? [[22, 16]]
                      : place === 'bottom-left'
                        ? [[22, 84]]
                        : place === 'bottom-right'
                          ? [[76, 84]]
                          : place === 'center'
                            ? [[50, 50]]
                            : place === 'grid-2x2'
                              ? [
                                  [28, 28],
                                  [72, 28],
                                  [28, 72],
                                  [72, 72],
                                ]
                              : place === 'diagonal-repeat'
                                ? [
                                    [26, 22],
                                    [74, 22],
                                    [44, 50],
                                    [26, 78],
                                    [74, 78],
                                  ]
                                : [[74, 16]];
                  return coords.map(([px, py], i) => (
                    <span
                      key={i}
                      className="wm-preview-stamp"
                      style={{
                        left: `${px}%`,
                        top: `${py}%`,
                        color: col,
                        opacity: op,
                        fontSize: '10px',
                        fontWeight: 700,
                        padding: st === 'plain' ? '0' : '3px 6px',
                        border:
                          st === 'plain'
                            ? 'none'
                            : st === 'double-border'
                              ? `2px double ${col}`
                              : `1.5px solid ${col}`,
                        background: st === 'filled' ? `${col}22` : 'transparent',
                        transform: `translate(-50%, -50%) rotate(${ang}deg)`,
                      }}
                    >
                      {txt}
                    </span>
                  ));
                })()}
              </div>
            </div>
          )}

          {tool.id === 'pdf-highlight' && (
            <div className="wm-preview-wrap">
              <div className="wm-preview-meta">
                <span className="eyebrow">LIVE HIGHLIGHT STYLE PREVIEW</span>
                <small>
                  {String(settings.style || 'solid')} · {Math.round(Number(settings.opacity ?? 0.3) * 100)}%
                </small>
              </div>
              <div className="highlight-preview-box">
                <span className="hl-sample-text">
                  Quarterly financial summary &amp; approved client deliverables
                </span>
                <span
                  className={`hl-overlay style-${String(settings.style || 'solid')}`}
                  style={{
                    '--hl-color': String(settings.color || '#ffdc4a'),
                    '--hl-opacity': Number(settings.opacity ?? 0.3),
                  } as React.CSSProperties}
                />
              </div>
            </div>
          )}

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
