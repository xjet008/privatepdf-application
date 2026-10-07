'use client';
import { useRef, useState, useEffect } from 'react';
import { useSession } from './Session';
import { WorkflowPanel } from './WorkflowPanel';
import { byteSize } from '@/lib/engines/detection';
import { analyzeURL, importResource, type ImportResource } from '@/lib/platform/web-import';
export function FileTray() {
  const session = useSession(),
    input = useRef<HTMLInputElement>(null),
    folder = useRef<HTMLInputElement>(null),
    [error, setError] = useState(''),
    [drawer, setDrawer] = useState(''),
    [url, setUrl] = useState(''),
    [resource, setResource] = useState<ImportResource | null>(null),
    [busy, setBusy] = useState(false),
    [notice, setNotice] = useState(''),
    [storage, setStorage] = useState(0);
  const importAbort = useRef<AbortController | null>(null);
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
    if (drawer === 'privacy') navigator.storage?.estimate().then((e) => setStorage(e.usage || 0));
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
      setNotice(
        'Offline caching enabled. Visited engines cache as they load; files are never cached.',
      );
    } catch {
      setError('Offline caching needs a secure origin and service worker support.');
    }
  }
  return (
    <section
      className="file-tray"
      aria-label="Workspace file tray"
      onDragOver={(e) => e.preventDefault()}
      onDrop={(e) => {
        e.preventDefault();
        void add(Array.from(e.dataTransfer.files));
      }}
    >
      <div className="tray-header">
        <div>
          <strong>Open once. Keep working.</strong>
          <small>
            {session.entries.length} files ·{' '}
            {byteSize(session.entries.reduce((n, e) => n + e.file.size, 0))} in session memory
          </small>
        </div>
        <div className="tray-actions">
          <button className="text-button" disabled={!session.canUndo} onClick={session.undo}>
            Undo result selection
          </button>
          <button className="text-button" disabled={!session.canRedo} onClick={session.redo}>
            Redo result selection
          </button>
          <button className="secondary" onClick={() => input.current?.click()}>
            Open files
          </button>
          <button className="text-button" onClick={() => folder.current?.click()}>
            Open folder
          </button>
          <button
            className="text-button"
            aria-expanded={drawer === 'workflow'}
            onClick={() => setDrawer(drawer === 'workflow' ? '' : 'workflow')}
          >
            Workflows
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
        </div>
      </div>
      {session.entries.length > 0 && (
        <div className="tray-actions">
          <button className="text-button" onClick={() => session.selectAll(true)}>
            Select all files
          </button>
          <button className="text-button" onClick={() => session.selectAll(false)}>
            Deselect all files
          </button>
        </div>
      )}
      {session.entries.length > 0 && (
        <div className="tray-files">
          {session.entries.slice(0, 100).map((e) => (
            <div className={`tray-file ${e.selected ? 'selected' : ''}`} key={e.id}>
              <label>
                <input type="checkbox" checked={e.selected} onChange={() => session.select(e.id)} />
                <span title={e.file.name}>
                  {e.file.name}
                  <small>
                    {e.file.type} · {byteSize(e.file.size)}
                  </small>
                </span>
              </label>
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
            <p>
              Showing the first 100 files; {session.entries.length} remain available for batch
              processing.
            </p>
          )}
        </div>
      )}
      {drawer === 'workflow' && <WorkflowPanel />}
      {drawer === 'url' && (
        <div className="workspace-drawer">
          <h2>Import a direct public URL</h2>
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
          <button className="secondary" disabled={busy || !url} onClick={() => network('analyze')}>
            Analyze URL
          </button>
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
          <h2>Privacy center</h2>
          <p>
            Files and tool outputs stay in session memory. Closing or reloading clears them. Saved
            workflow settings, favorites and theme use browser storage. Saved workflow settings can
            include text you explicitly enter; file contents are not stored there.
          </p>
          <p>
            Browser storage used by this origin: {byteSize(storage)}. File processing is local. URL
            imports contact only the source you choose.
          </p>
          <p>
            Capabilities:{' '}
            {typeof OffscreenCanvas !== 'undefined'
              ? 'OffscreenCanvas available'
              : 'OffscreenCanvas unavailable'}{' '}
            · {typeof Worker !== 'undefined' ? 'Workers available' : 'Workers unavailable'} ·{' '}
            {typeof window !== 'undefined' && 'showSaveFilePicker' in window
              ? 'Native save picker available'
              : 'Download fallback'}
            .
          </p>
          <div className="tray-actions">
            <button
              className="secondary"
              onClick={() => {
                session.clear();
                setNotice('Workspace files cleared from session memory.');
              }}
            >
              Clear workspace
            </button>
            <button className="secondary" onClick={enableOffline}>
              Enable offline caching
            </button>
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
                    if (reg.active?.scriptURL.endsWith('/sw.js')) await reg.unregister();
                setNotice('Saved settings and app caches removed. Reload to reset the interface.');
              }}
            >
              Clear settings & app caches
            </button>
          </div>
        </div>
      )}
      {notice && <p role="status">{notice}</p>}
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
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
