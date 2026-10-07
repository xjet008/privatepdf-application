'use client';
import { useState, useEffect } from 'react';
import { BookOpen, FileText, ChevronLeft, ChevronRight } from 'lucide-react';
export function PdfPreview({ file }: { file?: File }) {
  const [src, setSrc] = useState(''),
    [page, setPage] = useState(1),
    [count, setCount] = useState(0),
    [error, setError] = useState('');
  useEffect(() => {
    setPage(1);
    setCount(0);
  }, [file]);
  useEffect(() => {
    let canceled = false,
      url = '',
      document: import('pdfjs-dist').PDFDocumentProxy | undefined;
    setSrc('');
    setError('');
    if (!file) return;
    (async () => {
      if (file.type !== 'application/pdf' && !/\.pdf$/i.test(file.name)) {
        url = URL.createObjectURL(file);
        if (!canceled) setSrc(url);
        return;
      }
      const { openRendered, renderPage } = await import('@/lib/pdf-renderer');
      document = await openRendered(new Uint8Array(await file.arrayBuffer()));
      if (canceled) return;
      setCount(document.numPages);
      const canvas = await renderPage(document, Math.min(page, document.numPages), 0.55);
      const image = canvas.toDataURL('image/png');
      canvas.width = canvas.height = 0;
      if (!canceled) setSrc(image);
    })()
      .catch(() => {
        if (!canceled)
          setError('Preview unavailable. Valid unencrypted PDFs can still be processed.');
      })
      .finally(() => document?.loadingTask.destroy());
    return () => {
      canceled = true;
      if (url) URL.revokeObjectURL(url);
    };
  }, [file, page]);
  return (
    <div className="preview-panel">
      <div className="panel-label">
        <span>DOCUMENT PREVIEW</span>
        <BookOpen size={15} />
      </div>
      <div className="preview-sheet">
        {src ? (
          <img src={src} alt={`${file?.name}, page ${page}`} />
        ) : (
          <div className="preview-empty">
            <FileText size={38} strokeWidth={1} />
            <p>{error || (file ? 'Preparing preview…' : 'Your document will appear here')}</p>
          </div>
        )}
      </div>
      {count > 0 && (
        <div className="pagination">
          <button
            aria-label="Previous page"
            disabled={page <= 1}
            onClick={() => setPage((p) => p - 1)}
          >
            <ChevronLeft size={16} />
          </button>
          <span>
            Page {Math.min(page, count)} of {count}
          </span>
          <button
            aria-label="Next page"
            disabled={page >= count}
            onClick={() => setPage((p) => p + 1)}
          >
            <ChevronRight size={16} />
          </button>
        </div>
      )}
      <p className="caption">Preview of the original document.</p>
    </div>
  );
}
