'use client';
import { useEffect, useRef, useState } from 'react';
import type { PDFDocumentProxy } from 'pdfjs-dist';
import type { Settings } from '@/lib/platform/types';
import type { PageEdit } from '@/lib/platform/pdf-edit-model';

type Row = { id: string; page: number; rotation: number };
export function PageOrganizer({
  file,
  value,
  onChange,
}: {
  file?: File;
  value: Settings;
  onChange: (value: Settings) => void;
}) {
  const [rows, setRows] = useState<Row[]>([]),
    [images, setImages] = useState<Record<number, string>>({}),
    [offset, setOffset] = useState(0),
    [status, setStatus] = useState(''),
    [revision, setRevision] = useState(0);
  const doc = useRef<PDFDocumentProxy | null>(null),
    count = useRef(0),
    drag = useRef<number | null>(null),
    change = useRef(onChange),
    settings = useRef(value);
  change.current = onChange;
  settings.current = value;
  function update(next: Row[]) {
    setRows(next);
    change.current({
      ...settings.current,
      layout: JSON.stringify(next.map(({ page, rotation }): PageEdit => ({ page, rotation }))),
    });
  }
  useEffect(() => {
    let alive = true,
      opened: PDFDocumentProxy | null = null;
    setRows([]);
    setImages({});
    setOffset(0);
    doc.current = null;
    count.current = 0;
    change.current({ ...settings.current, layout: '[]' });
    if (!file) {
      setStatus('Select one PDF in the tray to organize its pages.');
      return;
    }
    setStatus('Reading page list…');
    void (async () => {
      try {
        const { openRendered } = await import('@/lib/pdf-renderer');
        if (!alive) return;
        opened = await openRendered(new Uint8Array(await file.arrayBuffer()));
        if (!alive) {
          await opened.loadingTask.destroy();
          return;
        }
        if (opened.numPages > 1000)
          throw new Error('The visual organizer supports up to 1,000 pages.');
        doc.current = opened;
        count.current = opened.numPages;
        update(
          Array.from({ length: opened.numPages }, (_, i) => ({
            id: crypto.randomUUID(),
            page: i + 1,
            rotation: 0,
          })),
        );
        setStatus('Drag cards or use the move buttons. Export applies the displayed order.');
        setRevision((r) => r + 1);
      } catch (e) {
        if (alive) setStatus(e instanceof Error ? e.message : 'Unable to preview this PDF.');
      }
    })();
    return () => {
      alive = false;
      doc.current = null;
      void opened?.loadingTask.destroy();
    };
  }, [file]);
  const visible = rows.slice(offset, offset + 12),
    key = visible.map((r) => r.page).join(',');
  useEffect(() => {
    let alive = true;
    const pdf = doc.current;
    if (pdf)
      void (async () => {
        const { renderPage } = await import('@/lib/pdf-renderer');
        for (const n of new Set(key.split(',').filter(Boolean).map(Number))) {
          if (!alive) break;
          if (images[n]) continue;
          try {
            const p = await pdf.getPage(n),
              v = p.getViewport({ scale: 1 });
            const canvas = await renderPage(
              pdf,
              n,
              Math.min(0.4, 240 / Math.max(v.width, v.height)),
            );
            const url = canvas.toDataURL('image/jpeg', 0.75);
            canvas.width = canvas.height = 0;
            if (alive) setImages((old) => ({ ...old, [n]: url }));
          } catch {
            if (alive)
              setStatus(
                'Some page previews are unavailable. You can still organize the page list.',
              );
          }
        }
      })();
    return () => {
      alive = false;
    };
  }, [key, revision]);
  useEffect(() => {
    if (offset >= rows.length && offset > 0)
      setOffset(Math.max(0, Math.floor((rows.length - 1) / 12) * 12));
  }, [rows.length, offset]);
  function move(i: number, to: number) {
    if (to < 0 || to >= rows.length) return;
    const next = [...rows],
      [item] = next.splice(i, 1);
    next.splice(to, 0, item);
    update(next);
  }
  return (
    <div className="page-organizer">
      <p role="status">{status}</p>
      {rows.length > 0 && (
        <>
          <div className="workflow-toolbar">
            <strong>{rows.length} output pages</strong>
            <button
              className="secondary"
              onClick={() => {
                update(
                  Array.from({ length: count.current }, (_, i) => ({
                    id: crypto.randomUUID(),
                    page: i + 1,
                    rotation: 0,
                  })),
                );
                setOffset(0);
              }}
            >
              Reset page order
            </button>
          </div>
          <div className="page-card-grid">
            {visible.map((r, j) => {
              const i = offset + j;
              return (
                <article
                  className="page-edit-card"
                  key={r.id}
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
                  <div className="page-thumbnail">
                    {images[r.page] ? (
                      <img
                        alt={`Original page ${r.page}`}
                        src={images[r.page]}
                        style={{ transform: `rotate(${r.rotation}deg)` }}
                      />
                    ) : (
                      <span>Page {r.page}</span>
                    )}
                  </div>
                  <strong>
                    {i + 1}. Original page {r.page}
                  </strong>
                  <small>Rotation: +{r.rotation}°</small>
                  <div className="page-card-actions">
                    <button
                      className="text-button"
                      aria-label={`Move output page ${i + 1} earlier`}
                      disabled={i === 0}
                      onClick={() => move(i, i - 1)}
                    >
                      ←
                    </button>
                    <button
                      className="text-button"
                      aria-label={`Move output page ${i + 1} later`}
                      disabled={i === rows.length - 1}
                      onClick={() => move(i, i + 1)}
                    >
                      →
                    </button>
                    <button
                      className="text-button"
                      aria-label={`Rotate output page ${i + 1}`}
                      onClick={() =>
                        update(
                          rows.map((x) =>
                            x.id === r.id ? { ...x, rotation: (x.rotation + 90) % 360 } : x,
                          ),
                        )
                      }
                    >
                      Rotate
                    </button>
                    <button
                      className="text-button"
                      aria-label={`Duplicate output page ${i + 1}`}
                      disabled={rows.length >= 1000}
                      onClick={() =>
                        update([
                          ...rows.slice(0, i + 1),
                          { ...r, id: crypto.randomUUID() },
                          ...rows.slice(i + 1),
                        ])
                      }
                    >
                      Duplicate
                    </button>
                    <button
                      className="text-button"
                      aria-label={`Remove output page ${i + 1}`}
                      disabled={rows.length === 1}
                      onClick={() => update(rows.filter((x) => x.id !== r.id))}
                    >
                      Remove
                    </button>
                  </div>
                </article>
              );
            })}
          </div>
          <div className="workflow-toolbar">
            <button
              className="secondary"
              disabled={offset === 0}
              onClick={() => setOffset(offset - 12)}
            >
              Previous cards
            </button>
            <span>
              {offset + 1}–{Math.min(offset + 12, rows.length)} of {rows.length}
            </span>
            <button
              className="secondary"
              disabled={offset + 12 >= rows.length}
              onClick={() => setOffset(offset + 12)}
            >
              Next cards
            </button>
          </div>
        </>
      )}
    </div>
  );
}
