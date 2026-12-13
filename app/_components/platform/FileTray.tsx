'use client';
import { useRef, useState, useEffect, useMemo } from 'react';
import { useSession } from './Session';
import { WorkflowPanel } from './WorkflowPanel';
import { byteSize } from '@/lib/engines/detection';
import { analyzeURL, importResource, type ImportResource } from '@/lib/platform/web-import';
import {
  loadBusinessProfile,
  saveBusinessProfile,
  clearBusinessProfile,
  defaultBusinessProfile,
  type BusinessProfile,
} from '@/lib/platform/business-profile';

const PDF_BUDGET_BYTES = 100 * 1048576;

export function FileTray({
  onOpenTool,
  compact = false,
  activeToolId,
}: {
  onOpenTool?: (toolId: string) => void;
  compact?: boolean;
  activeToolId?: string;
}) {
  const session = useSession(),
    trayRef = useRef<HTMLElement>(null),
    input = useRef<HTMLInputElement>(null),
    folder = useRef<HTMLInputElement>(null),
    [error, setError] = useState(''),
    [drawer, setDrawer] = useState(''),
    [expanded, setExpanded] = useState(false),
    [activePreset, setActivePreset] = useState<string | undefined>(undefined),
    [url, setUrl] = useState(''),
    [resource, setResource] = useState<ImportResource | null>(null),
    [busy, setBusy] = useState(false),
    [notice, setNotice] = useState(''),
    [storage, setStorage] = useState(0),
    [offlineEnabled, setOfflineEnabled] = useState(false),
    [profile, setProfile] = useState<BusinessProfile>(defaultBusinessProfile);
  const importAbort = useRef<AbortController | null>(null);

  const checkOfflineStatus = async () => {
    try {
      if (!('serviceWorker' in navigator)) return;
      const regs = await navigator.serviceWorker.getRegistrations();
      setOfflineEnabled(
        regs.some((r) => (r.active || r.waiting || r.installing)?.scriptURL.endsWith('/sw.js')),
      );
    } catch {
      setOfflineEnabled(false);
    }
  };

  useEffect(() => {
    setProfile(loadBusinessProfile());
    void checkOfflineStatus();
  }, []);

  useEffect(() => {
    // Collapse the desk and clear stale banners when switching to or between tools.
    setExpanded(false);
    setDrawer('');
    setNotice('');
    setError('');
  }, [activeToolId]);

  useEffect(() => {
    if (!notice) return;
    const timer = window.setTimeout(() => setNotice(''), 4500);
    return () => window.clearTimeout(timer);
  }, [notice]);

  useEffect(() => {
    if (!error) return;
    const timer = window.setTimeout(() => setError(''), 7000);
    return () => window.clearTimeout(timer);
  }, [error]);

  useEffect(() => {
    if (!drawer) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setDrawer('');
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [drawer]);

  useEffect(() => {
    const scrollTray = () => {
      requestAnimationFrame(() => {
        trayRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
      });
    };
    const onOpenPreset = (event: Event) => {
      const presetId = String((event as CustomEvent).detail || '');
      if (presetId) {
        setActivePreset(presetId);
        setDrawer('workflow');
        setExpanded(true);
        scrollTray();
      }
    };
    const onOpenProfile = () => {
      setDrawer('profile');
      setExpanded(true);
      scrollTray();
    };
    const onOpenFiles = () => {
      input.current?.click();
    };
    window.addEventListener('privatepdf-open-preset', onOpenPreset);
    window.addEventListener('privatepdf-open-profile', onOpenProfile);
    window.addEventListener('privatepdf-open-files', onOpenFiles);
    return () => {
      window.removeEventListener('privatepdf-open-preset', onOpenPreset);
      window.removeEventListener('privatepdf-open-profile', onOpenProfile);
      window.removeEventListener('privatepdf-open-files', onOpenFiles);
    };
  }, []);

  const add = async (files: File[], source: 'local' | 'clipboard' = 'local') => {
    try {
      await session.add(files, source);
      setError('');
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Unable to open files.');
    }
  };

  useEffect(() => {
    const paste = (event: ClipboardEvent) => {
      if ((event.target as HTMLElement)?.closest('input,textarea,[contenteditable]')) return;
      const files = Array.from(event.clipboardData?.files || []);
      if (files.length) {
        event.preventDefault();
        void add(files, 'clipboard');
      } else {
        const text = event.clipboardData?.getData('text/plain');
        if (text) {
          event.preventDefault();
          void add([new File([text], 'clipboard.txt', { type: 'text/plain' })], 'clipboard');
        }
      }
    };
    window.addEventListener('paste', paste);
    return () => {
      window.removeEventListener('paste', paste);
      importAbort.current?.abort();
    };
  }, [session.add]);

  useEffect(() => {
    if (drawer === 'privacy') {
      navigator.storage?.estimate().then((e) => setStorage(e.usage || 0));
      void checkOfflineStatus();
    }
  }, [drawer]);

  useEffect(() => {
    const listener = (event: Event) => setError(String((event as CustomEvent).detail));
    const clear = () => {
      importAbort.current?.abort();
      setResource(null);
      setUrl('');
      setError('');
    };
    window.addEventListener('privatepdf-error', listener);
    window.addEventListener('privatepdf-clear', clear);
    return () => {
      window.removeEventListener('privatepdf-error', listener);
      window.removeEventListener('privatepdf-clear', clear);
    };
  }, []);

  const selectedEntries = useMemo(
    () => session.entries.filter((e) => e.selected),
    [session.entries],
  );
  const totalBytes = useMemo(
    () => session.entries.reduce((n, e) => n + e.file.size, 0),
    [session.entries],
  );
  const selectedBytes = useMemo(
    () => selectedEntries.reduce((n, e) => n + e.file.size, 0),
    [selectedEntries],
  );
  const budgetPct = Math.min(100, Math.round((selectedBytes / PDF_BUDGET_BYTES) * 100));

  const suggestions = useMemo(() => {
    if (!selectedEntries.length) return [];
    const types = new Set(selectedEntries.map((e) => e.file.type));
    const hasPdf = types.has('application/pdf');
    const hasCsv = types.has('text/csv') || types.has('text/tab-separated-values');
    const hasImage = Array.from(types).some((t) => t.startsWith('image/'));

    if (hasPdf && selectedEntries.length > 1) {
      return [
        { id: 'merge', label: 'Merge PDFs' },
        { id: 'bates', label: 'Bates numbering' },
        { id: 'pdf-form-export', label: 'Export form data' },
        { id: 'zip-create', label: 'Package ZIP' },
      ];
    }
    if (hasPdf) {
      return [
        { id: 'pdf-cover-sheet', label: 'Add cover sheet' },
        { id: 'pdf-stamp', label: 'Stamp PDF' },
        { id: 'compress', label: 'Optimize PDF' },
        { id: 'pdf-form-export', label: 'Export form data' },
      ];
    }
    if (hasCsv) {
      return [
        { id: 'csv-filter', label: 'Filter rows' },
        { id: 'csv-summary', label: 'Summarize by group' },
        { id: 'csv-columns', label: 'Select columns' },
        { id: 'csv-pdf', label: 'Export PDF table' },
      ];
    }
    if (hasImage) {
      return [
        { id: 'images', label: 'Images to PDF' },
        { id: 'image-compress', label: 'Compress images' },
        { id: 'metadata-clean', label: 'Strip EXIF' },
      ];
    }
    return [];
  }, [selectedEntries]);

  async function network(action: 'analyze' | 'import') {
    setBusy(true);
    setError('');
    const controller = new AbortController();
    importAbort.current = controller;
    try {
      if (action === 'analyze') setResource(await analyzeURL(url, controller.signal));
      else if (resource) {
        const file = await importResource(resource, controller.signal);
        if (controller.signal.aborted) throw new DOMException('Import cancelled.', 'AbortError');
        await session.add([file], 'url');
        setResource(null);
        setUrl('');
        setDrawer('');
        setNotice(`Imported "${file.name}" into Document Desk.`);
      }
    } catch (e) {
      setError(
        e instanceof TypeError
          ? 'Source blocked browser access. CORS or network permissions are required; use a direct accessible URL or official local export.'
          : e instanceof Error
            ? e.message
            : 'Import failed.',
      );
    } finally {
      setBusy(false);
      importAbort.current = null;
    }
  }

  async function enableOffline() {
    try {
      const registration = await navigator.serviceWorker.register('/sw.js');
      await navigator.serviceWorker.ready;
      const assets = Array.from(document.querySelectorAll<HTMLScriptElement>('script[src]'))
        .map((e) => e.src)
        .concat(
          Array.from(document.querySelectorAll<HTMLLinkElement>('link[rel=stylesheet]')).map(
            (e) => e.href,
          ),
        );
      (registration.active || registration.waiting || registration.installing)?.postMessage({
        type: 'CACHE_URLS',
        urls: ['/', '/app', ...assets],
      });
      setOfflineEnabled(true);
      setDrawer('');
      setNotice(
        'Offline caching enabled. Visited engines cache as they load; files are never cached.',
      );
    } catch {
      setError('Offline caching needs a secure origin and service worker support.');
    }
  }

  async function disableOffline() {
    try {
      if ('caches' in window) {
        for (const key of await caches.keys()) {
          if (key.startsWith('privatepdf-')) await caches.delete(key);
        }
      }
      if ('serviceWorker' in navigator) {
        for (const reg of await navigator.serviceWorker.getRegistrations()) {
          if ((reg.active || reg.waiting || reg.installing)?.scriptURL.endsWith('/sw.js')) {
            await reg.unregister();
          }
        }
      }
      setOfflineEnabled(false);
      navigator.storage?.estimate().then((e) => setStorage(e.usage || 0));
      setDrawer('');
      setNotice('Offline caching disabled and cached app files removed.');
    } catch {
      setError('Unable to disable offline caching in this browser.');
    }
  }

  const isCollapsed = compact && !expanded && !drawer;

  return (
    <section
      ref={trayRef}
      className={isCollapsed ? 'file-tray file-tray-compact' : 'file-tray'}
      aria-label="Workspace file tray"
      onDragOver={(e) => e.preventDefault()}
      onDrop={(e) => {
        e.preventDefault();
        void add(Array.from(e.dataTransfer.files));
      }}
    >
      {isCollapsed ? (
        <div className="tray-header">
          <div className="tray-compact-summary tabular-nums">
            <strong>Document Desk</strong>
            <span>
              {selectedEntries.length}/{session.entries.length} selected · {byteSize(totalBytes)}
              {session.importingCount > 0 && ` · Inspecting ${session.importingCount}…`}
            </span>
          </div>
          <div className="tray-actions">
            <button className="secondary" onClick={() => input.current?.click()}>
              Add files
            </button>
            <button className="text-button" onClick={() => setExpanded(true)}>
              Expand desk
            </button>
          </div>
        </div>
      ) : (
        <>
          <div className="tray-header">
            <div>
              <strong>Document Desk · Open once, keep working</strong>
              <small className="tabular-nums">
                {session.entries.length} file{session.entries.length === 1 ? '' : 's'} ·{' '}
                {byteSize(totalBytes)} in local memory
                {session.importingCount > 0 && ` · Inspecting ${session.importingCount} incoming…`}
              </small>
            </div>
            <div className="tray-actions">
              <div className="tray-history-group" role="group" aria-label="Session history">
                <button className="text-button" disabled={!session.canUndo} onClick={session.undo}>
                  Undo
                </button>
                <button className="text-button" disabled={!session.canRedo} onClick={session.redo}>
                  Redo
                </button>
              </div>
              <span className="toolbar-divider" aria-hidden="true" />
              <button className="primary" onClick={() => input.current?.click()}>
                Open files
              </button>
              <button className="secondary" onClick={() => folder.current?.click()}>
                Open folder
              </button>
              <span className="toolbar-divider" aria-hidden="true" />
              <button
                className="text-button"
                aria-expanded={drawer === 'workflow'}
                onClick={() => setDrawer(drawer === 'workflow' ? '' : 'workflow')}
              >
                Workflows
              </button>
              <button
                className="text-button"
                aria-expanded={drawer === 'profile'}
                onClick={() => setDrawer(drawer === 'profile' ? '' : 'profile')}
              >
                Business profile
              </button>
              <button
                className="text-button"
                aria-expanded={drawer === 'url'}
                onClick={() => setDrawer(drawer === 'url' ? '' : 'url')}
              >
                Import URL
              </button>
              <button
                className="text-button"
                aria-expanded={drawer === 'privacy'}
                onClick={() => setDrawer(drawer === 'privacy' ? '' : 'privacy')}
              >
                Privacy center
              </button>
              {compact && (
                <button
                  className="text-button"
                  onClick={() => {
                    setDrawer('');
                    setExpanded(false);
                  }}
                >
                  Collapse
                </button>
              )}
            </div>
          </div>

      {session.entries.length > 0 && (
        <div className="tray-meta-bar">
          <div className="tray-actions">
            <button className="text-button" onClick={() => session.selectAll(true)}>
              Select all ({session.entries.length})
            </button>
            <button className="text-button" onClick={() => session.selectAll(false)}>
              Deselect all
            </button>
          </div>
          <div className="budget-meter" title="Selected batch size vs 100 MB PDF budget">
            <span className="tabular-nums">
              Selected: {byteSize(selectedBytes)} / 100 MB PDF budget
            </span>
            <div className="budget-track" aria-hidden="true">
              <div
                className={`budget-fill ${budgetPct >= 85 ? 'budget-warn' : ''}`}
                style={{ width: `${budgetPct}%` }}
              />
            </div>
          </div>
        </div>
      )}

      {suggestions.length > 0 && onOpenTool && (
        <div className="smart-suggestions" aria-label="Suggested next actions">
          <span className="eyebrow">NEXT ACTIONS</span>
          {suggestions.map((s) => (
            <button
              key={s.id}
              type="button"
              className="suggestion-chip"
              onClick={() => onOpenTool(s.id)}
            >
              {s.label}
            </button>
          ))}
        </div>
      )}

      {session.entries.length > 0 && (
        <div className="tray-ledger">
          {session.entries.slice(0, 100).map((e) => (
            <div className={`tray-ledger-row ${e.selected ? 'selected' : ''}`} key={e.id}>
              <label>
                <input type="checkbox" checked={e.selected} onChange={() => session.select(e.id)} />
                <span className="tray-ledger-name" title={e.file.name}>
                  {e.file.name}
                </span>
              </label>
              <span className="tray-ledger-type">{e.file.type || 'file'}</span>
              <span className="tray-ledger-size tabular-nums">{byteSize(e.file.size)}</span>
              <span className="tray-ledger-source">{e.source}</span>
              <button
                className="text-button"
                aria-label={`Remove ${e.file.name} from workspace`}
                onClick={() => session.remove(e.id)}
              >
                ×
              </button>
            </div>
          ))}
          {session.entries.length > 100 && (
            <p className="caption">
              Showing the first 100 files; {session.entries.length} remain available for batch
              processing.
            </p>
          )}
        </div>
      )}

      {drawer === 'workflow' && <WorkflowPanel initialPresetId={activePreset} />}

      {drawer === 'profile' && (
        <div className="workspace-drawer">
          <div className="drawer-header">
            <h2>Local business profile</h2>
            <button
              type="button"
              className="icon-button"
              aria-label="Close business profile"
              onClick={() => setDrawer('')}
            >
              ×
            </button>
          </div>
          <p>
            Save your company letterhead, default currency, tax rate, footer, and Bates prefix
            locally in this browser. Tools like Quote &amp; PO Builder, Cover Sheet, Headers, and
            Bates Numbering will pre-fill these defaults automatically.
          </p>
          <div className="schema-fields">
            <div className="field">
              <label htmlFor="bp-company">Company name</label>
              <input
                id="bp-company"
                value={profile.companyName}
                onChange={(e) => setProfile({ ...profile, companyName: e.target.value })}
                placeholder="Acme Advisory LLC"
              />
            </div>
            <div className="field">
              <label htmlFor="bp-email">Contact email</label>
              <input
                id="bp-email"
                value={profile.contactEmail}
                onChange={(e) => setProfile({ ...profile, contactEmail: e.target.value })}
                placeholder="billing@acme.example"
              />
            </div>
            <div className="field">
              <label htmlFor="bp-address">Business address</label>
              <input
                id="bp-address"
                value={profile.companyAddress}
                onChange={(e) => setProfile({ ...profile, companyAddress: e.target.value })}
                placeholder="120 Commerce St, Suite 400"
              />
            </div>
            <div className="field">
              <label htmlFor="bp-currency">Default currency</label>
              <input
                id="bp-currency"
                value={profile.defaultCurrency}
                onChange={(e) => setProfile({ ...profile, defaultCurrency: e.target.value })}
                placeholder="USD"
              />
            </div>
            <div className="field">
              <label htmlFor="bp-tax">Default tax rate (%)</label>
              <input
                id="bp-tax"
                type="number"
                min={0}
                max={100}
                step={0.1}
                value={profile.defaultTaxRate}
                onChange={(e) =>
                  setProfile({ ...profile, defaultTaxRate: Number(e.target.value) || 0 })
                }
              />
            </div>
            <div className="field">
              <label htmlFor="bp-bates">Default Bates prefix</label>
              <input
                id="bp-bates"
                value={profile.defaultBatesPrefix}
                onChange={(e) => setProfile({ ...profile, defaultBatesPrefix: e.target.value })}
                placeholder="DOC-"
              />
            </div>
            <div className="field">
              <label htmlFor="bp-footer">Default document footer</label>
              <input
                id="bp-footer"
                value={profile.defaultFooter}
                onChange={(e) => setProfile({ ...profile, defaultFooter: e.target.value })}
              />
            </div>
          </div>
          <div className="tray-actions">
            <button
              className="primary"
              onClick={() => {
                saveBusinessProfile(profile);
                setDrawer('');
                setNotice('Business profile saved locally in this browser.');
              }}
            >
              Save profile locally
            </button>
            <button
              className="secondary"
              onClick={() => {
                clearBusinessProfile();
                setProfile({ ...defaultBusinessProfile });
                setDrawer('');
                setNotice('Business profile disabled and cleared.');
              }}
            >
              Disable &amp; reset profile
            </button>
          </div>
        </div>
      )}

      {drawer === 'url' && (
        <div className="workspace-drawer">
          <div className="drawer-header">
            <h2>Import a direct public URL</h2>
            <button
              type="button"
              className="icon-button"
              aria-label="Close URL import"
              onClick={() => setDrawer('')}
            >
              ×
            </button>
          </div>
          <p>
            The source receives your request and IP address. Browser CORS permission is required.
            File contents are processed locally after import.
          </p>
          <label className="field">
            Direct file URL
            <input
              type="url"
              value={url}
              onChange={(e) => {
                setUrl(e.target.value);
                setResource(null);
              }}
              placeholder="https://example.com/report.pdf"
            />
          </label>
          <div className="tray-actions">
            <button
              className="secondary"
              disabled={busy || !url}
              onClick={() => network('analyze')}
            >
              {busy ? 'Analyzing…' : 'Analyze URL'}
            </button>
            {/^https?:\/\//i.test(url.trim()) && (
              <a
                className="text-button"
                href={url.trim()}
                target="_blank"
                rel="noopener noreferrer"
              >
                Open link in new tab to save &amp; drop here
              </a>
            )}
          </div>
          {resource && (
            <div>
              <p>
                {resource.domain} · {resource.filename} · {resource.mime} ·{' '}
                {resource.size === null ? 'Size unknown' : byteSize(resource.size)}
              </p>
              <button className="primary" disabled={busy} onClick={() => network('import')}>
                Import into workspace
              </button>
            </div>
          )}
          {busy && (
            <button className="secondary" onClick={() => importAbort.current?.abort()}>
              Cancel import
            </button>
          )}
        </div>
      )}

      {drawer === 'privacy' && (
        <div className="workspace-drawer">
          <div className="drawer-header">
            <h2>Privacy center</h2>
            <button
              type="button"
              className="icon-button"
              aria-label="Close privacy center"
              onClick={() => setDrawer('')}
            >
              ×
            </button>
          </div>
          <p>
            Files and tool outputs stay in session memory. Closing or reloading clears them. Saved
            workflow settings, business profile defaults, favorites and theme use browser storage.
            File contents are never stored there.
          </p>
          <p className="tabular-nums">
            Browser storage used by this origin: {byteSize(storage)}. File processing is local. URL
            imports contact only the source you choose.
          </p>
          <p>
            Capabilities:{' '}
            {typeof OffscreenCanvas !== 'undefined'
              ? 'OffscreenCanvas available'
              : 'OffscreenCanvas unavailable'}{' '}
            · {typeof Worker !== 'undefined' ? 'Worker pool available' : 'Workers unavailable'} ·{' '}
            {typeof window !== 'undefined' && 'showSaveFilePicker' in window
              ? 'Native save picker available'
              : 'Download fallback'}
            .
          </p>
          <p className="drawer-status-row">
            Offline caching:{' '}
            <strong className={`status-pill ${offlineEnabled ? 'status-done' : 'status-active'}`}>
              {offlineEnabled ? 'Enabled' : 'Disabled'}
            </strong>
          </p>
          <div className="tray-actions">
            <button
              className="secondary"
              onClick={() => {
                session.clear();
                setDrawer('');
                setNotice('Workspace files cleared from session memory.');
              }}
            >
              Clear workspace
            </button>
            {offlineEnabled ? (
              <button className="secondary" onClick={disableOffline}>
                Disable offline caching
              </button>
            ) : (
              <button className="primary" onClick={enableOffline}>
                Enable offline caching
              </button>
            )}
            <button
              className="secondary"
              onClick={async () => {
                for (const key of Object.keys(localStorage))
                  if (key.startsWith('privatepdf-')) localStorage.removeItem(key);
                if ('caches' in window)
                  for (const key of await caches.keys())
                    if (key.startsWith('privatepdf-')) await caches.delete(key);
                if ('serviceWorker' in navigator)
                  for (const reg of await navigator.serviceWorker.getRegistrations())
                    if ((reg.active || reg.waiting || reg.installing)?.scriptURL.endsWith('/sw.js'))
                      await reg.unregister();
                setOfflineEnabled(false);
                setProfile({ ...defaultBusinessProfile });
                setDrawer('');
                setNotice('Saved settings and app caches removed. Reload to reset the interface.');
              }}
            >
              Clear settings &amp; app caches
            </button>
          </div>
        </div>
      )}

        </>
      )}

      {notice && (
        <div className="tray-banner" role="status">
          <span>{notice}</span>
          <button
            type="button"
            className="text-button"
            aria-label="Dismiss notice"
            onClick={() => setNotice('')}
          >
            ×
          </button>
        </div>
      )}
      {error && (
        <div className="tray-banner tray-banner-error" role="alert">
          <span>{error}</span>
          <button
            type="button"
            className="text-button"
            aria-label="Dismiss error"
            onClick={() => setError('')}
          >
            ×
          </button>
        </div>
      )}
      <input
        ref={input}
        type="file"
        multiple
        hidden
        aria-label="Open workspace files"
        onChange={(e) => {
          void add(Array.from(e.target.files || []));
          e.target.value = '';
        }}
      />
      <input
        ref={folder}
        type="file"
        multiple
        hidden
        aria-label="Open workspace folder"
        {...{ webkitdirectory: '' }}
        onChange={(e) => {
          void add(Array.from(e.target.files || []));
          e.target.value = '';
        }}
      />
    </section>
  );
}
