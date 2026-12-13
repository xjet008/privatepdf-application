'use client';
import { useEffect, useMemo, useRef, useState } from 'react';
import { productionTools } from '@/lib/platform/registry';
import { workflowPresets } from '@/lib/platform/workflow-presets';

type PaletteItem =
  | { kind: 'tool'; id: string; title: string; subtitle: string; badge: string; keywords: string }
  | { kind: 'preset'; id: string; title: string; subtitle: string; badge: string; keywords: string };

export function CommandPalette({
  open,
  onClose,
  onSelectTool,
  onSelectPreset,
}: {
  open: boolean;
  onClose: () => void;
  onSelectTool: (toolId: string) => void;
  onSelectPreset: (presetId: string) => void;
}) {
  const [query, setQuery] = useState('');
  const [cursor, setCursor] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);

  const items = useMemo<PaletteItem[]>(() => {
    const presetItems: PaletteItem[] = workflowPresets.map((p) => ({
      kind: 'preset',
      id: p.id,
      title: p.name,
      subtitle: p.description,
      badge: `Workflow · ${p.category}`,
      keywords: `${p.name} ${p.description} ${p.category} workflow preset`.toLowerCase(),
    }));
    const toolItems: PaletteItem[] = productionTools.map((t) => ({
      kind: 'tool',
      id: t.id,
      title: t.name,
      subtitle: t.description,
      badge: t.category,
      keywords: `${t.name} ${t.description} ${t.category} ${t.keywords.join(' ')} ${t.aliases.join(' ')}`.toLowerCase(),
    }));
    return [...presetItems, ...toolItems];
  }, []);

  const matches = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return items.slice(0, 14);
    const terms = q.split(/\s+/);
    return items.filter((item) => terms.every((term) => item.keywords.includes(term))).slice(0, 18);
  }, [items, query]);

  useEffect(() => {
    if (open) {
      setQuery('');
      setCursor(0);
      requestAnimationFrame(() => inputRef.current?.focus());
    }
  }, [open]);

  useEffect(() => {
    setCursor(0);
  }, [query]);

  if (!open) return null;

  function activate(item: PaletteItem) {
    onClose();
    if (item.kind === 'tool') onSelectTool(item.id);
    else onSelectPreset(item.id);
  }

  return (
    <div
      className="palette-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label="Command palette"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="palette-panel">
        <div className="palette-input-row">
          <input
            ref={inputRef}
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Escape') onClose();
              else if (e.key === 'ArrowDown') {
                e.preventDefault();
                setCursor((c) => (matches.length ? (c + 1) % matches.length : 0));
              } else if (e.key === 'ArrowUp') {
                e.preventDefault();
                setCursor((c) => (matches.length ? (c - 1 + matches.length) % matches.length : 0));
              } else if (e.key === 'Enter' && matches[cursor]) {
                e.preventDefault();
                activate(matches[cursor]);
              }
            }}
            placeholder="Jump to any tool or business workflow… (Esc to close)"
            aria-label="Search tools and workflows"
          />
          <kbd>ESC</kbd>
        </div>
        <ul className="palette-list" role="listbox">
          {matches.map((item, idx) => (
            <li key={`${item.kind}-${item.id}`} role="option" aria-selected={idx === cursor}>
              <button
                type="button"
                className={idx === cursor ? 'palette-item active' : 'palette-item'}
                onMouseEnter={() => setCursor(idx)}
                onClick={() => activate(item)}
              >
                <div>
                  <strong>{item.title}</strong>
                  <small>{item.subtitle}</small>
                </div>
                <span className="palette-badge">{item.badge}</span>
              </button>
            </li>
          ))}
          {!matches.length && (
            <li className="palette-empty">No matching tools or workflows found.</li>
          )}
        </ul>
      </div>
    </div>
  );
}
