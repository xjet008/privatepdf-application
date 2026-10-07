'use client';
import { useEffect, useState } from 'react';
import { PdfPreview } from './PdfPreview';
export function FilePreview({ file }: { file?: File }) {
  const [url, setUrl] = useState(''),
    [text, setText] = useState('');
  useEffect(() => {
    setText('');
    if (!file) return;
    let disposed = false;
    const next = URL.createObjectURL(file);
    setUrl(next);
    if (file.type.startsWith('text/') || file.type === 'application/json')
      file
        .slice(0, 50000)
        .text()
        .then((t) => {
          if (!disposed) setText(t);
        });
    return () => {
      disposed = true;
      URL.revokeObjectURL(next);
    };
  }, [file]);
  if (file?.type === 'application/pdf') return <PdfPreview file={file} />;
  return (
    <aside className="universal-preview" aria-label="File preview">
      <div className="panel-label">REVIEW FILE</div>
      {!file ? (
        <p>Select a file in the tray.</p>
      ) : file.type.startsWith('image/') &&
        !['image/svg+xml', 'image/heic', 'image/tiff'].includes(file.type) ? (
        <img src={url} alt={file.name} />
      ) : file.type.startsWith('audio/') ? (
        <audio controls src={url} />
      ) : file.type.startsWith('video/') ? (
        <video controls src={url} />
      ) : text ? (
        <pre>{text}</pre>
      ) : (
        <p>
          {file.name}
          <br />
          {file.type}
          <br />A visual preview is not available for this type. Use an inspection or extraction
          tool.
        </p>
      )}
    </aside>
  );
}
