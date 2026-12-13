'use client';

import {
  useEffect,
  useRef,
  useState,
  useId,
  cloneElement,
  isValidElement,
  type ReactNode,
  type ReactElement,
} from 'react';
import {
  ArrowDownToLine,
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  BadgeCheck,
  BookOpen,
  Check,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  CircleHelp,
  Combine,
  Copy,
  File,
  Files,
  FileText,
  FolderOpen,
  FormInput,
  GalleryHorizontalEnd,
  GripVertical,
  Hash,
  ImageIcon,
  Info,
  Layers,
  LayoutGrid,
  LockKeyhole,
  Maximize,
  Menu,
  Minimize,
  Moon,
  PenLine,
  Plus,
  Receipt,
  RotateCw,
  Scissors,
  Search,
  Settings2,
  ShieldCheck,
  Stamp,
  Star,
  Sun,
  Trash2,
  Type,
  X,
  type LucideIcon,
} from 'lucide-react';
import {
  categories,
  productionTools as tools,
  toolById,
  matchesType,
  type Category,
} from '@/lib/platform/registry';
import { SessionProvider, useSession } from './platform/Session';
import { FileTray } from './platform/FileTray';
import { CommandPalette } from './platform/CommandPalette';
import { loadBusinessProfile, type BusinessProfile } from '@/lib/platform/business-profile';
import { PdfPreview as Preview } from './platform/PdfPreview';
import { ToolPanel } from './platform/ToolPanel';
import { runJob } from '@/lib/platform/jobs';
import type { Settings } from '@/lib/platform/types';
type ToolId = string;
import { defaults, invoiceTotals, type Options, type ResultFile } from '@/lib/pdf-model';
import type { FormField } from '@/lib/pdf-engine';

const icons: Record<string, LucideIcon> = {
  combine: Combine,
  scissors: Scissors,
  minimize: Minimize,
  files: Files,
  trash: Trash2,
  order: GripVertical,
  rotate: RotateCw,
  image: ImageIcon,
  gallery: GalleryHorizontalEnd,
  text: FileText,
  file: File,
  type: Type,
  stamp: Stamp,
  pen: PenLine,
  hash: Hash,
  expand: Maximize,
  form: FormInput,
  layers: Layers,
  badge: BadgeCheck,
  receipt: Receipt,
  settings: Settings2,
  info: Info,
  compare: Copy,
};
const size = (bytes: number) =>
  bytes < 1024
    ? `${bytes} B`
    : bytes < 1048576
      ? `${(bytes / 1024).toFixed(1)} KB`
      : `${(bytes / 1048576).toFixed(1)} MB`;
const noFiles = ['invoice', 'text-pdf'];
const pageTools = [
  'extract',
  'remove',
  'reorder',
  'rotate',
  'watermark',
  'numbers',
  'bates',
  'pdf-images',
  'text',
  'word',
];
type History = { tool: string; outputs: number; time: string };
function Icon({ name, ...props }: { name: string; size?: number; className?: string }) {
  const I = icons[name] || FileText;
  return <I {...props} aria-hidden="true" />;
}
function Field({ label, hint, children }: { label: string; hint?: string; children: ReactNode }) {
  const id = useId();
  return (
    <div className="field">
      <label htmlFor={id}>{label}</label>
      {isValidElement(children)
        ? cloneElement(children as ReactElement<{ id: string; 'aria-describedby'?: string }>, {
            id,
            'aria-describedby': hint ? `${id}-hint` : undefined,
          })
        : children}
      {hint && <small id={`${id}-hint`}>{hint}</small>}
    </div>
  );
}
function NumberField({
  label,
  value,
  onChange,
  min = 0,
  max,
  step = 1,
}: {
  label: string;
  value: number;
  onChange: (n: number) => void;
  min?: number;
  max?: number;
  step?: number;
}) {
  return (
    <Field label={label}>
      <input
        type="number"
        value={Number.isFinite(value) ? value : ''}
        min={min}
        max={max}
        step={step}
        onChange={(e) => onChange(e.target.valueAsNumber)}
      />
    </Field>
  );
}

export default function Workspace() {
  return (
    <SessionProvider>
      <WorkspaceInner />
    </SessionProvider>
  );
}
function WorkspaceInner() {
  const session = useSession();
  const controller = useRef<AbortController | null>(null);
  const [category, setCategory] = useState<Category>('All tools');
  const [query, setQuery] = useState(''),
    [favoritesOnly, setFavoritesOnly] = useState(false),
    [favorites, setFavorites] = useState<string[]>([]);
  const [active, setActive] = useState<ToolId | null>(null);
  const files = session.entries
    .filter(
      (e) => e.selected && (!active || matchesType(e.file.type, toolById(active)!.inputTypes)),
    )
    .map((e) => e.file);
  const setFiles = (next: File[] | ((previous: File[]) => File[])) =>
    session.replaceSelection(typeof next === 'function' ? next(files) : next);
  const [options, setOptions] = useState<Options>({
    ...defaults,
    items: defaults.items.map((i) => ({ ...i })),
  });
  const [results, setResults] = useState<(ResultFile & { url: string })[]>([]),
    [fields, setFields] = useState<FormField[]>([]);
  const [busy, setBusy] = useState(false),
    [status, setStatus] = useState(''),
    [error, setError] = useState('');
  const [viewMode, setViewMode] = useState<'grid' | 'ledger'>('grid');
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [bizProfile, setBizProfile] = useState<BusinessProfile | null>(null);
  const [history, setHistory] = useState<History[]>([]),
    [dark, setDark] = useState(false),
    [dragging, setDragging] = useState(false);
  const input = useRef<HTMLInputElement>(null),
    search = useRef<HTMLInputElement>(null),
    help = useRef<HTMLDialogElement>(null),
    title = useRef<HTMLHeadingElement>(null);
  const fileVersion = useRef(0),
    resultUrls = useRef<string[]>([]);
  const tool = active ? toolById(active) : undefined;
  const patch = <K extends keyof Options>(key: K, value: Options[K]) =>
    setOptions((o) => ({ ...o, [key]: value }));
  useEffect(() => {
    try {
      const saved = JSON.parse(localStorage.getItem('privatepdf-favorites') || '[]');
      if (Array.isArray(saved))
        setFavorites(saved.filter((id: unknown) => typeof id === 'string' && toolById(id)));
      const theme = localStorage.getItem('privatepdf-theme') === 'dark';
      setDark(theme);
      document.documentElement.dataset.theme = theme ? 'dark' : 'light';
      setBizProfile(loadBusinessProfile());
    } catch {
      /* Preferences are optional in restricted browsers. */
    }
    const onKey = (event: KeyboardEvent) => {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault();
        setPaletteOpen((open) => !open);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('keydown', onKey);
      resultUrls.current.forEach((url) => URL.revokeObjectURL(url));
    };
  }, []);
  function toggleTheme() {
    const next = !dark;
    setDark(next);
    document.documentElement.dataset.theme = next ? 'dark' : 'light';
    try {
      localStorage.setItem('privatepdf-theme', next ? 'dark' : 'light');
    } catch {}
  }
  useEffect(() => {
    const clear = () => {
      controller.current?.abort();
      clearResults();
      setHistory([]);
      setFields([]);
      setError('');
      setOptions({ ...defaults, items: defaults.items.map((i) => ({ ...i })) });
    };
    window.addEventListener('privatepdf-clear', clear);
    const onProfile = () => setBizProfile(loadBusinessProfile());
    window.addEventListener('privatepdf-profile-updated', onProfile);
    return () => {
      window.removeEventListener('privatepdf-clear', clear);
      window.removeEventListener('privatepdf-profile-updated', onProfile);
      controller.current?.abort();
    };
  }, []);
  function toggleFavorite(id: string) {
    setFavorites((prev) => {
      const next = prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id];
      try {
        localStorage.setItem('privatepdf-favorites', JSON.stringify(next));
      } catch {}
      return next;
    });
  }
  function clearResults() {
    resultUrls.current.forEach((url) => URL.revokeObjectURL(url));
    resultUrls.current = [];
    setResults([]);
    setStatus('');
  }
  function openTool(id: ToolId | null) {
    if (busy) return;
    fileVersion.current++;
    clearResults();
    setError('');
    setFields([]);
    setActive(id);
    setOptions({
      ...defaults,
      text: id === 'text-pdf' ? '' : defaults.text,
      issueDate: new Date().toLocaleDateString('en-CA'),
      items: defaults.items.map((i) => ({ ...i })),
    });
    window.scrollTo({ top: 0, behavior: 'smooth' });
    requestAnimationFrame(() => title.current?.focus());
  }
  function chooseCategory(next: Category, starred = false) {
    if (busy) return;
    openTool(null);
    setCategory(next);
    setFavoritesOnly(starred);
    setQuery('');
  }
  function addFiles(incoming: File[]) {
    setError('');
    clearResults();
    const allowed = active === 'images' ? /\.(png|jpe?g)$/i : /\.pdf$/i;
    if (incoming.some((f) => !allowed.test(f.name) || f.size === 0)) {
      setError(
        active === 'images' ? 'Choose nonempty PNG or JPEG images.' : 'Choose nonempty PDF files.',
      );
      return;
    }
    if (
      [...files, ...incoming].length > 30 ||
      [...files, ...incoming].reduce((s, f) => s + f.size, 0) > 100 * 1048576
    ) {
      setError(
        'Use up to 30 files and 100 MB per batch. For larger jobs, use the local Python toolkit.',
      );
      return;
    }
    if (active === 'forms' && files.length + incoming.length > 1) {
      setError('Fill one form at a time.');
      return;
    }
    if (active === 'compare' && files.length + incoming.length > 2) {
      setError('Comparison requires exactly two PDFs.');
      return;
    }
    const next = [...files, ...incoming];
    setFiles(next);
    fileVersion.current++;
    if (active === 'forms' && next.length) {
      const version = fileVersion.current;
      import('@/lib/pdf-engine')
        .then(async ({ inspectForms }) => {
          const list = await inspectForms(new Uint8Array(await next[0].arrayBuffer()));
          if (version !== fileVersion.current) return;
          setFields(list);
          patch('fields', Object.fromEntries(list.map((f) => [f.name, f.value])));
          if (!list.length) setError('This PDF has no standard fillable form fields.');
        })
        .catch(() => {
          if (version === fileVersion.current)
            setError('Unable to read form fields. Choose a valid unencrypted PDF.');
        });
    }
  }
  const selectedKey = session.entries
    .filter((e) => e.selected)
    .map((e) => e.id)
    .join(',');
  useEffect(() => {
    if (active !== 'forms' || !files[0]) return;
    let cancelled = false;
    import('@/lib/pdf-engine')
      .then(async ({ inspectForms }) => {
        const list = await inspectForms(new Uint8Array(await files[0].arrayBuffer()));
        if (cancelled) return;
        setFields(list);
        patch('fields', Object.fromEntries(list.map((f) => [f.name, f.value])));
        if (!list.length) setError('This PDF has no standard fillable form fields.');
      })
      .catch(() => {
        if (!cancelled) setError('Unable to read form fields. Choose a valid unencrypted PDF.');
      });
    return () => {
      cancelled = true;
    };
  }, [active, selectedKey]);
  async function run() {
    if (!active || busy) return;
    setBusy(true);
    setError('');
    clearResults();
    setStatus('Preparing your files…');
    try {
      if (files.reduce((n, f) => n + f.size, 0) > 100 * 1048576)
        throw new Error('Select at most 100 MB of PDFs per operation.');
      controller.current = new AbortController();
      const inputs = await Promise.all(
        files.map(async (f) => ({ name: f.name, bytes: new Uint8Array(await f.arrayBuffer()) })),
      );
      const output = await runJob(active, inputs, options as unknown as Settings, {
        signal: controller.current.signal,
        progress: (p) => setStatus(p.stage),
      });
      if (controller.current.signal.aborted) throw new DOMException('Job cancelled.', 'AbortError');
      const downloadable = output.map((result) => ({
        ...result,
        url: URL.createObjectURL(
          new Blob([Uint8Array.from(result.bytes).buffer], { type: result.mime }),
        ),
      }));
      resultUrls.current = downloadable.map((r) => r.url);
      setResults(downloadable);
      setStatus('Your documents are ready.');
      setHistory((h) =>
        [
          {
            tool: tool?.name || active,
            outputs: output.length,
            time: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
          },
          ...h,
        ].slice(0, 8),
      );
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Something went wrong. Try another file.');
      setStatus('');
    } finally {
      setBusy(false);
      controller.current = null;
    }
  }
  async function downloadBundle() {
    setBusy(true);
    setError('');
    try {
      const { zipResults } = await import('@/lib/pdf-engine'),
        result = await zipResults(results);
      const url = URL.createObjectURL(
        new Blob([Uint8Array.from(result.bytes).buffer], { type: result.mime }),
      );
      const a = document.createElement('a');
      a.href = url;
      a.download = result.name;
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch {
      setError('Unable to create a ZIP. Download the files individually.');
    } finally {
      setBusy(false);
    }
  }
  const filtered = tools.filter(
    (t) =>
      (category === 'All tools' || t.category === category) &&
      (!favoritesOnly || favorites.includes(t.id)) &&
      `${t.name} ${t.description} ${t.category} ${t.keywords.join(' ')} ${t.aliases.join(' ')}`
        .toLowerCase()
        .includes(query.toLowerCase()),
  );
  let totals = { subtotal: 0, tax: 0, total: 0 };
  try {
    totals = invoiceTotals(options.items, options.tax);
  } catch {}

  return (
    <div className="workspace">
      <a className="skip-link" href="#main-content">
        Skip to workspace
      </a>
      <aside className="sidebar" aria-label="Tool navigation">
        <button
          className="brand"
          onClick={() => chooseCategory('All tools')}
          disabled={busy}
          aria-label="PrivatePDF home"
        >
          <span className="brand-icon">
            <BookOpen size={23} strokeWidth={1.5} />
          </span>
          <span>
            Private<span className="brand-pdf">PDF</span>
            <small>THE DOCUMENT WORKSPACE</small>
          </span>
        </button>
        <div className="workspace-label">YOUR WORKSPACE</div>
        <nav aria-label="Tool categories">
          <button
            className={
              !active && category === 'All tools' && !favoritesOnly
                ? 'nav-item selected'
                : 'nav-item'
            }
            onClick={() => chooseCategory('All tools')}
            disabled={busy}
          >
            <LayoutGrid size={18} />
            All tools<span className="nav-count">{tools.length}</span>
          </button>
          <button
            className={favoritesOnly && !active ? 'nav-item selected' : 'nav-item'}
            onClick={() => chooseCategory('All tools', true)}
            disabled={busy}
          >
            <Star size={18} />
            Favorites<span className="nav-count">{favorites.length}</span>
          </button>
          <div className="nav-divider" />
          {categories.slice(1).map((c, i) => (
            <button
              key={c}
              className={!active && category === c ? 'nav-item selected' : 'nav-item'}
              onClick={() => chooseCategory(c)}
              disabled={busy}
            >
              <Icon name={['files', 'rotate', 'pen', 'receipt', 'info'][i]} size={18} />
              {c}
            </button>
          ))}
        </nav>
        <div className="sidebar-bottom">
          <button className="nav-item" onClick={() => help.current?.showModal()}>
            <CircleHelp size={18} />
            Help &amp; privacy
          </button>
          <div className="made-by">
            Made with care by JET <span>v3.2</span>
          </div>
        </div>
      </aside>
      <div className="main-shell">
        <header className="topbar">
          <div className="breadcrumb">
            <button
              type="button"
              className="breadcrumb-link"
              onClick={() => chooseCategory('All tools')}
              disabled={busy}
            >
              Workspace
            </button>
            <ChevronRight size={13} />
            <strong>{tool?.name || (favoritesOnly ? 'Favorites' : category)}</strong>
          </div>
          <div className="topbar-actions">
            <button
              type="button"
              className="topbar-search-btn"
              onClick={() => setPaletteOpen(true)}
              aria-label="Quick search tools and workflows"
            >
              <Search size={14} />
              <span>Quick jump</span>
              <kbd>Ctrl K</kbd>
            </button>
            <span className="private-badge">
              <LockKeyhole size={12} />
              Private by design
            </span>
            <button
              className="icon-button"
              aria-label={dark ? 'Use light theme' : 'Use dark theme'}
              title={dark ? 'Switch to light theme' : 'Switch to dark theme'}
              onClick={toggleTheme}
            >
              {dark ? <Sun size={18} /> : <Moon size={18} />}
            </button>
            <button
              className="icon-button"
              aria-label="Open help"
              title="Help & privacy"
              onClick={() => help.current?.showModal()}
            >
              <CircleHelp size={18} />
            </button>
            <button
              type="button"
              className="avatar"
              title={
                bizProfile?.companyName
                  ? `Business profile: ${bizProfile.companyName}`
                  : 'Configure business profile'
              }
              aria-label="Open business profile"
              onClick={() => window.dispatchEvent(new Event('privatepdf-open-profile'))}
            >
              {bizProfile?.companyName
                ? bizProfile.companyName
                    .trim()
                    .split(/\s+/)
                    .slice(0, 2)
                    .map((w) => w[0]?.toUpperCase() || '')
                    .join('')
                : 'P'}
            </button>
          </div>
        </header>
        <main id="main-content">
          <FileTray
            compact={Boolean(active)}
            activeToolId={active || undefined}
            onOpenTool={(id) => openTool(id as ToolId)}
          />
          {!active ? (
            <>
              <section className="executive-desk">
                <div className="desk-main">
                  <div className="eyebrow">PRIVATEPDF · EXECUTIVE DOCUMENT DESK</div>
                  <h1 ref={title} tabIndex={-1}>
                    Classical precision for daily document operations.
                  </h1>
                  <p>
                    Open files once and process locally in your browser with parallel worker
                    execution—zero cloud uploads, zero data retention.
                  </p>
                </div>
                <div className="desk-sidebar">
                  <div className="desk-metrics tabular-nums">
                    <button
                      type="button"
                      className="desk-metric-card"
                      onClick={() => window.dispatchEvent(new Event('privatepdf-open-files'))}
                      title="Add files to Document Desk"
                    >
                      <small>FILES IN DESK</small>
                      <strong>{session.entries.length}</strong>
                    </button>
                    <button
                      type="button"
                      className="desk-metric-card"
                      disabled={history.length === 0}
                      onClick={() =>
                        document
                          .getElementById('session-history')
                          ?.scrollIntoView({ behavior: 'smooth', block: 'start' })
                      }
                      title={
                        history.length > 0
                          ? 'Jump to session activity'
                          : 'No completed jobs yet in this session'
                      }
                    >
                      <small>JOBS THIS SESSION</small>
                      <strong>{history.length}</strong>
                    </button>
                    <button
                      type="button"
                      className="desk-metric-card desk-metric-profile"
                      onClick={() => window.dispatchEvent(new Event('privatepdf-open-profile'))}
                      title="Open local business profile settings"
                    >
                      <small>
                        PROFILE <span className="metric-cue">Edit</span>
                      </small>
                      <strong>{bizProfile?.companyName || 'Not set'}</strong>
                    </button>
                  </div>
                  <div className="desk-quick-actions">
                    <button
                      type="button"
                      className="secondary"
                      onClick={() =>
                        window.dispatchEvent(
                          new CustomEvent('privatepdf-open-preset', { detail: 'client-delivery' }),
                        )
                      }
                    >
                      Client delivery packet
                    </button>
                    <button
                      type="button"
                      className="secondary"
                      onClick={() => openTool('pdf-quote-po' as ToolId)}
                    >
                      Quote &amp; PO builder
                    </button>
                    <button
                      type="button"
                      className="secondary"
                      onClick={() => window.dispatchEvent(new Event('privatepdf-open-profile'))}
                    >
                      Edit business profile
                    </button>
                  </div>
                </div>
              </section>
              <section className="tool-library">
                <div className="library-heading">
                  <div>
                    <div className="eyebrow">THE TOOL COLLECTION</div>
                    <h2>
                      {favoritesOnly
                        ? 'Your favorites'
                        : category === 'All tools'
                          ? 'Tools for the whole job'
                          : category}
                    </h2>
                  </div>
                  <div className="library-controls">
                    <label className="search">
                      <Search size={16} />
                      <input
                        ref={search}
                        aria-label="Search tools"
                        value={query}
                        onChange={(e) => setQuery(e.target.value)}
                        placeholder="Find a tool…"
                      />
                      <kbd>Ctrl K</kbd>
                    </label>
                    <div className="view-toggle" role="group" aria-label="Tool layout view">
                      <button
                        type="button"
                        className={viewMode === 'grid' ? 'active' : ''}
                        onClick={() => setViewMode('grid')}
                      >
                        Cards
                      </button>
                      <button
                        type="button"
                        className={viewMode === 'ledger' ? 'active' : ''}
                        onClick={() => setViewMode('ledger')}
                      >
                        Ledger
                      </button>
                    </div>
                  </div>
                </div>
                <div className="filters" role="group" aria-label="Filter tools">
                  {categories.map((c) => (
                    <button
                      key={c}
                      className={category === c ? 'filter active' : 'filter'}
                      onClick={() => {
                        setCategory(c);
                        setFavoritesOnly(false);
                      }}
                    >
                      {c}
                    </button>
                  ))}
                </div>
                <div className={viewMode === 'ledger' ? 'tool-ledger' : 'tool-grid'}>
                  {filtered.map((t) => (
                    <article className="tool-card" key={t.id}>
                      <button className="tool-open" onClick={() => openTool(t.id)}>
                        <div className="card-top">
                          <span
                            className={`tool-icon tone-${t.category.split(' ')[0].toLowerCase()}`}
                          >
                            <Icon name={t.icon} size={23} />
                          </span>
                          {t.featured && <span className="popular">ESSENTIAL</span>}
                        </div>
                        <h3>{t.name}</h3>
                        <p>{t.description}</p>
                        <div className="card-bottom">
                          <span>{t.category}</span>
                          <ArrowRight size={16} />
                        </div>
                      </button>
                      <button
                        className={`favorite ${favorites.includes(t.id) ? 'is-favorite' : ''}`}
                        onClick={() => toggleFavorite(t.id)}
                        aria-label={`${favorites.includes(t.id) ? 'Remove' : 'Add'} ${t.name} ${favorites.includes(t.id) ? 'from' : 'to'} favorites`}
                        aria-pressed={favorites.includes(t.id)}
                      >
                        <Star size={15} fill={favorites.includes(t.id) ? 'currentColor' : 'none'} />
                      </button>
                    </article>
                  ))}
                </div>
                {!filtered.length && (
                  <div className="empty-state">
                    <Search size={28} />
                    <h3>{favoritesOnly ? 'Keep your go-to tools close.' : 'No tools found.'}</h3>
                    <p>
                      {favoritesOnly
                        ? 'Select the star on a tool to add it here.'
                        : 'Try a different search or category.'}
                    </p>
                    <button
                      className="secondary"
                      onClick={() => {
                        setQuery('');
                        setCategory('All tools');
                        setFavoritesOnly(false);
                      }}
                    >
                      Show all tools
                    </button>
                  </div>
                )}
              </section>
              <section className="business-banner">
                <span className="business-icon">
                  <Receipt size={26} />
                </span>
                <div>
                  <div className="eyebrow">A BETTER WORKDAY</div>
                  <h3>Small details. Professional results.</h3>
                  <p>
                    Build invoices, complete forms, and give every document a consistent finish.
                  </p>
                </div>
                <button className="secondary" onClick={() => chooseCategory('Business')}>
                  Explore business tools <ArrowRight size={15} />
                </button>
              </section>
              {history.length > 0 && (
                <section id="session-history" className="history">
                  <div className="library-heading">
                    <h2>This session</h2>
                    <button className="text-button" onClick={() => setHistory([])}>
                      Clear activity
                    </button>
                  </div>
                  {history.map((h, i) => (
                    <div className="history-row" key={i}>
                      <CheckCircle2 size={17} />
                      <strong>{h.tool}</strong>
                      <span>
                        {h.outputs} output{h.outputs === 1 ? '' : 's'}
                      </span>
                      <time>{h.time}</time>
                    </div>
                  ))}
                  <p className="caption">
                    Activity clears when you reload. File contents and names are never saved to
                    browser storage.
                  </p>
                </section>
              )}
            </>
          ) : (
            <>
              <button className="back-link" onClick={() => openTool(null)} disabled={busy}>
                <ArrowLeft size={16} /> Back to all tools
              </button>
              <div className="editor-heading">
                <span className="tool-icon">
                  <Icon name={tool!.icon} size={26} />
                </span>
                <div>
                  <div className="eyebrow">{tool!.category}</div>
                  <h1 ref={title} tabIndex={-1}>
                    {tool!.name}
                  </h1>
                  <p>{tool!.description}</p>
                </div>
                <button
                  className="icon-button favorite-heading"
                  onClick={() => toggleFavorite(active)}
                  aria-label="Toggle favorite"
                  aria-pressed={favorites.includes(active)}
                >
                  <Star size={20} fill={favorites.includes(active) ? 'currentColor' : 'none'} />
                </button>
              </div>
              {!['invoice', 'text-pdf', 'sign', 'forms'].includes(active) &&
                session.entries.filter((e) => e.selected).length !== files.length && (
                  <p className="caption">Only compatible selected files are used by this tool.</p>
                )}
              {tool!.engine !== 'pdf' || ['reverse-pdf', 'interleave-pdf'].includes(active) ? (
                <ToolPanel key={active} tool={tool!} />
              ) : (
                <div
                  className={`editor-layout ${noFiles.includes(active) ? 'creation-layout' : ''}`}
                >
                  <section className="editor-panel">
                    <fieldset disabled={busy}>
                      {!noFiles.includes(active) && (
                        <>
                          <div className="step-title">
                            <span>01</span>
                            <h2>Choose your documents</h2>
                            <small>
                              {active === 'images' ? 'PNG / JPG' : 'PDF'} · 100 MB per batch
                            </small>
                          </div>
                          <div
                            className={`dropzone ${dragging ? 'dragging' : ''}`}
                            onDragOver={(e) => {
                              e.preventDefault();
                              if (!busy) setDragging(true);
                            }}
                            onDragLeave={() => setDragging(false)}
                            onDrop={(e) => {
                              e.preventDefault();
                              setDragging(false);
                              if (!busy) addFiles(Array.from(e.dataTransfer.files));
                            }}
                          >
                            <span className="upload-icon">
                              <FolderOpen size={28} strokeWidth={1.4} />
                            </span>
                            <h3>Give your documents a place to land.</h3>
                            <p>Drag files here, or choose them from your device.</p>
                            <button className="primary" onClick={() => input.current?.click()}>
                              <Plus size={16} /> Choose{' '}
                              {active === 'images' ? 'images' : 'PDF files'}
                            </button>
                            <input
                              ref={input}
                              type="file"
                              aria-label="Choose documents"
                              accept={active === 'images' ? '.png,.jpg,.jpeg' : '.pdf'}
                              multiple={active !== 'forms'}
                              hidden
                              onChange={(e) => {
                                addFiles(Array.from(e.target.files || []));
                                e.target.value = '';
                              }}
                            />
                          </div>
                          {files.length > 0 && (
                            <div className="file-list">
                              {files.map((f, i) => (
                                <div className="file-row" key={`${i}-${f.name}`}>
                                  <FileText size={20} />
                                  <div>
                                    <strong>{f.name}</strong>
                                    <small>{size(f.size)}</small>
                                  </div>
                                  <button
                                    className="icon-button"
                                    aria-label={`Move ${f.name} up`}
                                    disabled={i === 0}
                                    onClick={() =>
                                      setFiles((prev) => {
                                        const next = [...prev];
                                        [next[i - 1], next[i]] = [next[i], next[i - 1]];
                                        clearResults();
                                        return next;
                                      })
                                    }
                                  >
                                    <ArrowUp size={15} />
                                  </button>
                                  <button
                                    className="icon-button"
                                    aria-label={`Remove ${f.name}`}
                                    onClick={() => {
                                      fileVersion.current++;
                                      setFiles((prev) => prev.filter((_, n) => n !== i));
                                      setFields([]);
                                      patch('fields', {});
                                      clearResults();
                                    }}
                                  >
                                    <X size={17} />
                                  </button>
                                </div>
                              ))}
                            </div>
                          )}
                          <p className="caption">
                            {active === 'merge' || active === 'images'
                              ? 'Files are combined in the listed order. Use the arrows to arrange them.'
                              : active === 'compare'
                                ? 'First file: original. Second file: revised version.'
                                : active === 'forms'
                                  ? 'Choose one PDF to inspect its form fields.'
                                  : 'Select multiple PDFs to apply the same settings as a batch.'}
                          </p>
                        </>
                      )}
                      <div className="step-title">
                        <span>{noFiles.includes(active) ? '01' : '02'}</span>
                        <h2>{active === 'invoice' ? 'The invoice details' : 'Make it yours'}</h2>
                      </div>
                      <div className="settings-grid">
                        {pageTools.includes(active) && (
                          <Field
                            label={
                              active === 'remove'
                                ? 'Pages to remove'
                                : active === 'reorder'
                                  ? 'Page sequence'
                                  : 'Pages'
                            }
                            hint={
                              active === 'reorder'
                                ? 'For example: 3, 1-2, 3. Repeated pages are allowed.'
                                : active === 'remove'
                                  ? 'For example: 2, 4-6. Keep at least one page.'
                                  : 'Leave blank for all pages. For example: 1, 3-5.'
                            }
                          >
                            <input
                              value={options.pages}
                              onChange={(e) => patch('pages', e.target.value)}
                              placeholder={active === 'remove' ? 'e.g. 2, 4-6' : 'All pages'}
                            />
                          </Field>
                        )}
                        {active === 'split' && (
                          <NumberField
                            label="Pages in each part"
                            min={1}
                            value={options.chunk}
                            onChange={(n) => patch('chunk', n)}
                          />
                        )}
                        {active === 'rotate' && (
                          <Field label="Rotation">
                            <select
                              value={options.angle}
                              onChange={(e) => patch('angle', Number(e.target.value))}
                            >
                              <option value={90}>90° clockwise</option>
                              <option value={180}>180°</option>
                              <option value={270}>270° clockwise</option>
                            </select>
                          </Field>
                        )}
                        {['images', 'resize', 'text-pdf', 'invoice'].includes(active) && (
                          <Field label="Paper size">
                            <select
                              value={options.pageSize}
                              onChange={(e) =>
                                patch('pageSize', e.target.value as Options['pageSize'])
                              }
                            >
                              <option>A4</option>
                              <option>Letter</option>
                              {active === 'images' && (
                                <option value="Original">Fit to image</option>
                              )}
                            </select>
                          </Field>
                        )}
                        {active === 'watermark' && (
                          <>
                            <Field label="Watermark text">
                              <input
                                value={options.text}
                                maxLength={100}
                                onChange={(e) => patch('text', e.target.value)}
                              />
                            </Field>
                            <Field label="Placement &amp; repetition">
                              <select
                                value={options.watermarkLayout}
                                onChange={(e) =>
                                  patch(
                                    'watermarkLayout',
                                    e.target.value as Options['watermarkLayout'],
                                  )
                                }
                              >
                                <option value="single">Single centered</option>
                                <option value="grid-2x2">Repeated grid (2 × 2 · 4 per page)</option>
                                <option value="grid-3x3">Repeated grid (3 × 3 · 9 per page)</option>
                                <option value="diagonal-repeat">Full-page diagonal tile</option>
                                <option value="header-footer">Top &amp; bottom banners</option>
                                <option value="custom-grid">Custom rows × columns</option>
                              </select>
                            </Field>
                            {options.watermarkLayout === 'custom-grid' && (
                              <>
                                <NumberField
                                  label="Rows per page"
                                  min={1}
                                  max={8}
                                  value={options.watermarkRows}
                                  onChange={(n) => patch('watermarkRows', n)}
                                />
                                <NumberField
                                  label="Columns per page"
                                  min={1}
                                  max={8}
                                  value={options.watermarkCols}
                                  onChange={(n) => patch('watermarkCols', n)}
                                />
                              </>
                            )}
                            <Field label="Font style">
                              <select
                                value={options.watermarkFont}
                                onChange={(e) =>
                                  patch(
                                    'watermarkFont',
                                    e.target.value as Options['watermarkFont'],
                                  )
                                }
                              >
                                <option value="sans-bold">Helvetica Bold (Clean)</option>
                                <option value="sans">Helvetica Regular</option>
                                <option value="serif-bold">Times Bold (Classical)</option>
                                <option value="serif">Times Regular</option>
                                <option value="serif-italic">Times Italic</option>
                                <option value="mono">Courier Bold (Stamp)</option>
                              </select>
                            </Field>
                            <NumberField
                              label="Font size"
                              min={6}
                              max={120}
                              value={options.fontSize}
                              onChange={(n) => patch('fontSize', n)}
                            />
                            <div className="field">
                              <label>Orientation ({options.watermarkAngle}°)</label>
                              <div className="wm-chip-row" role="group" aria-label="Orientation presets">
                                {[
                                  { label: 'Diagonal', deg: 30 },
                                  { label: '45°', deg: 45 },
                                  { label: '-45°', deg: -45 },
                                  { label: 'Horizontal', deg: 0 },
                                  { label: 'Vertical', deg: 90 },
                                ].map((preset) => (
                                  <button
                                    key={preset.label}
                                    type="button"
                                    className={`wm-chip ${options.watermarkAngle === preset.deg ? 'active' : ''}`}
                                    onClick={() => patch('watermarkAngle', preset.deg)}
                                  >
                                    {preset.label}
                                  </button>
                                ))}
                              </div>
                              <input
                                type="range"
                                aria-label="Watermark angle in degrees"
                                min={-90}
                                max={90}
                                step={5}
                                value={options.watermarkAngle}
                                onChange={(e) => patch('watermarkAngle', Number(e.target.value))}
                              />
                            </div>
                            <div className="field">
                              <label>Color</label>
                              <div className="wm-color-row">
                                {[
                                  { name: 'Forest Ink', hex: '#264a40' },
                                  { name: 'Crimson', hex: '#9e2a2b' },
                                  { name: 'Navy Legal', hex: '#1e3a5f' },
                                  { name: 'Slate', hex: '#4b5563' },
                                  { name: 'Antique Brass', hex: '#80643c' },
                                ].map((c) => (
                                  <button
                                    key={c.hex}
                                    type="button"
                                    className={`wm-swatch ${options.watermarkColor.toLowerCase() === c.hex ? 'active' : ''}`}
                                    style={{ backgroundColor: c.hex }}
                                    title={c.name}
                                    aria-label={`Use ${c.name} color`}
                                    onClick={() => patch('watermarkColor', c.hex)}
                                  />
                                ))}
                                <input
                                  type="color"
                                  aria-label="Custom watermark color"
                                  className="wm-color-picker"
                                  value={options.watermarkColor}
                                  onChange={(e) => patch('watermarkColor', e.target.value)}
                                />
                              </div>
                            </div>
                            <Field label={`Opacity · ${Math.round(options.opacity * 100)}%`}>
                              <input
                                type="range"
                                min={0.05}
                                max={0.85}
                                step={0.05}
                                value={options.opacity}
                                onChange={(e) => patch('opacity', Number(e.target.value))}
                              />
                            </Field>
                            {options.watermarkLayout !== 'single' &&
                              options.watermarkLayout !== 'header-footer' && (
                                <Field label={`Repeat spacing · ${options.watermarkSpacing}%`}>
                                  <input
                                    type="range"
                                    min={60}
                                    max={160}
                                    step={10}
                                    value={options.watermarkSpacing}
                                    onChange={(e) =>
                                      patch('watermarkSpacing', Number(e.target.value))
                                    }
                                  />
                                </Field>
                              )}
                            <div className="wm-preview-wrap full" aria-label="Live watermark preview">
                              <div className="wm-preview-meta">
                                <span className="eyebrow">LIVE STYLE PREVIEW</span>
                                <small>
                                  {options.watermarkLayout === 'single'
                                    ? '1 watermark / page'
                                    : options.watermarkLayout === 'header-footer'
                                      ? '2 banners / page'
                                      : options.watermarkLayout === 'grid-2x2'
                                        ? '4 watermarks / page (2×2)'
                                        : options.watermarkLayout === 'grid-3x3'
                                          ? '9 watermarks / page (3×3)'
                                          : options.watermarkLayout === 'diagonal-repeat'
                                            ? 'Staggered full-page tile'
                                            : `${Math.max(1, Math.min(8, options.watermarkRows || 1)) * Math.max(1, Math.min(8, options.watermarkCols || 1))} watermarks / page (${options.watermarkRows}×${options.watermarkCols})`}
                                  {' · '}
                                  {options.watermarkAngle}°
                                </small>
                              </div>
                              <div className="wm-preview-sheet">
                                {(() => {
                                  const layout = options.watermarkLayout;
                                  const rows =
                                    layout === 'single'
                                      ? 1
                                      : layout === 'header-footer'
                                        ? 2
                                        : layout === 'grid-2x2'
                                          ? 2
                                          : layout === 'grid-3x3'
                                            ? 3
                                            : layout === 'diagonal-repeat'
                                              ? 4
                                              : Math.max(1, Math.min(8, options.watermarkRows || 1));
                                  const cols =
                                    layout === 'single' || layout === 'header-footer'
                                      ? 1
                                      : layout === 'grid-2x2'
                                        ? 2
                                        : layout === 'grid-3x3'
                                          ? 3
                                          : layout === 'diagonal-repeat'
                                            ? 3
                                            : Math.max(1, Math.min(8, options.watermarkCols || 1));
                                  const fontFamily = options.watermarkFont.startsWith('serif')
                                    ? "Georgia, 'Times New Roman', serif"
                                    : options.watermarkFont === 'mono'
                                      ? "'Courier New', Courier, monospace"
                                      : "system-ui, -apple-system, 'Segoe UI', sans-serif";
                                  const fontWeight = options.watermarkFont.includes('bold') || options.watermarkFont === 'mono' ? 700 : 400;
                                  const fontStyle = options.watermarkFont.includes('italic') ? 'italic' : 'normal';
                                  const scaledSize = Math.max(7, Math.min(20, options.fontSize * 0.34));
                                  const items: { x: number; y: number }[] = [];
                                  if (layout === 'single') {
                                    items.push({ x: 50, y: 50 });
                                  } else if (layout === 'header-footer') {
                                    items.push({ x: 50, y: 12 }, { x: 50, y: 88 });
                                  } else {
                                    for (let r = 0; r < rows; r++) {
                                      const y = rows === 1 ? 50 : 12 + (76 * (r + 0.5)) / rows;
                                      for (let c = 0; c < cols; c++) {
                                        const stagger =
                                          layout === 'diagonal-repeat' && r % 2 === 1 ? 14 : 0;
                                        const x =
                                          (cols === 1 ? 50 : 12 + (76 * (c + 0.5)) / cols) +
                                          stagger;
                                        if (x <= 96) items.push({ x, y });
                                      }
                                    }
                                  }
                                  return items.map((pt, idx) => (
                                    <span
                                      key={idx}
                                      className="wm-preview-stamp"
                                      style={{
                                        left: `${pt.x}%`,
                                        top: `${pt.y}%`,
                                        color: options.watermarkColor,
                                        opacity: options.opacity,
                                        fontSize: `${scaledSize}px`,
                                        fontFamily,
                                        fontWeight,
                                        fontStyle,
                                        transform: `translate(-50%, -50%) rotate(${-options.watermarkAngle}deg)`,
                                      }}
                                    >
                                      {options.text || 'CONFIDENTIAL'}
                                    </span>
                                  ));
                                })()}
                              </div>
                            </div>
                          </>
                        )}
                        {['numbers', 'bates'].includes(active) && (
                          <>
                            <Field label="Prefix">
                              <input
                                value={options.prefix}
                                maxLength={40}
                                onChange={(e) => patch('prefix', e.target.value)}
                                placeholder={active === 'bates' ? 'CASE-' : 'Page '}
                              />
                            </Field>
                            <NumberField
                              label="Starting number"
                              min={0}
                              value={options.start}
                              onChange={(n) => patch('start', n)}
                            />
                            {active === 'bates' && (
                              <NumberField
                                label="Number of digits"
                                min={1}
                                max={12}
                                value={options.padding}
                                onChange={(n) => patch('padding', n)}
                              />
                            )}
                            <Field label="Footer alignment">
                              <select
                                value={options.position}
                                onChange={(e) =>
                                  patch('position', e.target.value as Options['position'])
                                }
                              >
                                <option value="center">Center</option>
                                <option value="left">Left</option>
                                <option value="right">Right</option>
                              </select>
                            </Field>
                          </>
                        )}
                        {active === 'pdf-images' && (
                          <>
                            <Field label="Image format">
                              <select
                                value={options.format}
                                onChange={(e) =>
                                  patch('format', e.target.value as Options['format'])
                                }
                              >
                                <option value="png">PNG</option>
                                <option value="jpeg">JPEG</option>
                                <option value="webp">WebP</option>
                              </select>
                            </Field>
                            <Field label="Resolution">
                              <select
                                value={options.scale}
                                onChange={(e) => patch('scale', Number(e.target.value))}
                              >
                                <option value={1}>72 DPI · screen</option>
                                <option value={1.5}>108 DPI · balanced</option>
                                <option value={2}>144 DPI · detailed</option>
                                <option value={3}>216 DPI · print</option>
                              </select>
                            </Field>
                          </>
                        )}
                        {active === 'metadata' && (
                          <>
                            <label className="checkbox full">
                              <input
                                type="checkbox"
                                checked={options.clearMetadata}
                                onChange={(e) => patch('clearMetadata', e.target.checked)}
                              />
                              Remove document metadata (Info & XMP)
                            </label>
                            {!options.clearMetadata && (
                              <>
                                <Field label="Document title">
                                  <input
                                    value={options.title}
                                    onChange={(e) => patch('title', e.target.value)}
                                  />
                                </Field>
                                <Field label="Author">
                                  <input
                                    value={options.author}
                                    onChange={(e) => patch('author', e.target.value)}
                                  />
                                </Field>
                                <Field label="Subject">
                                  <input
                                    value={options.subject}
                                    onChange={(e) => patch('subject', e.target.value)}
                                  />
                                </Field>
                              </>
                            )}
                          </>
                        )}
                        {active === 'text-pdf' && (
                          <div className="full">
                            <Field
                              label="Your document text"
                              hint="Latin characters supported. Long text flows onto new pages."
                            >
                              <textarea
                                rows={12}
                                value={options.text}
                                maxLength={200000}
                                onChange={(e) => patch('text', e.target.value)}
                                placeholder="Every good document starts with a few words…"
                              />
                            </Field>
                          </div>
                        )}
                        {active === 'forms' &&
                          fields.map((field) => (
                            <div key={field.name} className="full">
                              {field.kind === 'checkbox' ? (
                                <label className="checkbox">
                                  <input
                                    type="checkbox"
                                    checked={Boolean(options.fields[field.name])}
                                    onChange={(e) =>
                                      patch('fields', {
                                        ...options.fields,
                                        [field.name]: e.target.checked,
                                      })
                                    }
                                  />
                                  {field.name}
                                </label>
                              ) : field.kind === 'unsupported' ? (
                                <p className="caption">
                                  {field.name}: this field type is preserved but cannot be edited
                                  here.
                                </p>
                              ) : (
                                <Field label={field.name}>
                                  {field.kind === 'choice' ? (
                                    <select
                                      value={String(options.fields[field.name] || '')}
                                      onChange={(e) =>
                                        patch('fields', {
                                          ...options.fields,
                                          [field.name]: e.target.value,
                                        })
                                      }
                                    >
                                      <option value="">Choose an option</option>
                                      {field.options?.map((value) => (
                                        <option key={value}>{value}</option>
                                      ))}
                                    </select>
                                  ) : (
                                    <input
                                      value={String(options.fields[field.name] || '')}
                                      onChange={(e) =>
                                        patch('fields', {
                                          ...options.fields,
                                          [field.name]: e.target.value,
                                        })
                                      }
                                    />
                                  )}
                                </Field>
                              )}
                            </div>
                          ))}
                        {active === 'sign' && (
                          <>
                            <Field label="Signature image" hint="Transparent PNG recommended.">
                              <input
                                type="file"
                                accept=".png,.jpg,.jpeg"
                                onChange={async (e) => {
                                  const f = e.target.files?.[0];
                                  if (f) {
                                    if (!/\.(png|jpe?g)$/i.test(f.name) || f.size > 10 * 1048576) {
                                      setError(
                                        'Choose a PNG or JPEG signature smaller than 10 MB.',
                                      );
                                      return;
                                    }
                                    try {
                                      patch('signature', new Uint8Array(await f.arrayBuffer()));
                                      setError('');
                                    } catch {
                                      setError('Unable to read the signature image.');
                                    }
                                  }
                                }}
                              />
                            </Field>
                            <NumberField
                              label="Page number"
                              min={1}
                              value={options.signaturePage}
                              onChange={(n) => patch('signaturePage', n)}
                            />
                            <NumberField
                              label="Width (points)"
                              min={10}
                              value={options.signatureWidth}
                              onChange={(n) => patch('signatureWidth', n)}
                            />
                            <NumberField
                              label="From left (points)"
                              value={options.signatureX}
                              onChange={(n) => patch('signatureX', n)}
                            />
                            <NumberField
                              label="From bottom (points)"
                              value={options.signatureY}
                              onChange={(n) => patch('signatureY', n)}
                            />
                          </>
                        )}
                        {active === 'invoice' && (
                          <>
                            <Field label="Your business" hint="Business name and contact details.">
                              <textarea
                                rows={3}
                                value={options.business}
                                onChange={(e) => patch('business', e.target.value)}
                              />
                            </Field>
                            <Field label="Bill to">
                              <textarea
                                rows={3}
                                value={options.customer}
                                onChange={(e) => patch('customer', e.target.value)}
                              />
                            </Field>
                            <Field label="Invoice number">
                              <input
                                value={options.invoiceNumber}
                                onChange={(e) => patch('invoiceNumber', e.target.value)}
                              />
                            </Field>
                            <Field label="Currency">
                              <select
                                value={options.currency}
                                onChange={(e) => patch('currency', e.target.value)}
                              >
                                {['USD', 'EUR', 'GBP', 'PKR', 'INR', 'AED', 'CAD', 'AUD'].map(
                                  (c) => (
                                    <option key={c}>{c}</option>
                                  ),
                                )}
                              </select>
                            </Field>
                            <Field label="Issue date">
                              <input
                                type="date"
                                value={options.issueDate}
                                onChange={(e) => patch('issueDate', e.target.value)}
                              />
                            </Field>
                            <Field label="Due date">
                              <input
                                type="date"
                                value={options.dueDate}
                                onChange={(e) => patch('dueDate', e.target.value)}
                              />
                            </Field>
                            <div className="invoice-items full">
                              {options.items.map((item, i) => (
                                <div className="invoice-item" key={i}>
                                  <Field label={`Item ${i + 1}`}>
                                    <input
                                      placeholder="Description"
                                      value={item.description}
                                      onChange={(e) =>
                                        patch(
                                          'items',
                                          options.items.map((x, n) =>
                                            n === i ? { ...x, description: e.target.value } : x,
                                          ),
                                        )
                                      }
                                    />
                                  </Field>
                                  <NumberField
                                    label="Quantity"
                                    min={0.01}
                                    step={0.01}
                                    value={item.quantity}
                                    onChange={(quantity) =>
                                      patch(
                                        'items',
                                        options.items.map((x, n) =>
                                          n === i ? { ...x, quantity } : x,
                                        ),
                                      )
                                    }
                                  />
                                  <NumberField
                                    label="Unit price"
                                    step={0.01}
                                    value={item.price}
                                    onChange={(price) =>
                                      patch(
                                        'items',
                                        options.items.map((x, n) =>
                                          n === i ? { ...x, price } : x,
                                        ),
                                      )
                                    }
                                  />
                                  <button
                                    className="icon-button"
                                    aria-label={`Remove item ${i + 1}`}
                                    disabled={options.items.length === 1}
                                    onClick={() =>
                                      patch(
                                        'items',
                                        options.items.filter((_, n) => n !== i),
                                      )
                                    }
                                  >
                                    <Trash2 size={16} />
                                  </button>
                                </div>
                              ))}
                              <button
                                className="secondary"
                                disabled={options.items.length >= 100}
                                onClick={() =>
                                  patch('items', [
                                    ...options.items,
                                    { description: '', quantity: 1, price: 0 },
                                  ])
                                }
                              >
                                <Plus size={14} /> Add line item
                              </button>
                            </div>
                            <NumberField
                              label="Tax rate (%)"
                              max={100}
                              step={0.01}
                              value={options.tax}
                              onChange={(n) => patch('tax', n)}
                            />
                            <div className="full">
                              <Field label="Notes & payment instructions">
                                <textarea
                                  value={options.notes}
                                  rows={3}
                                  onChange={(e) => patch('notes', e.target.value)}
                                />
                              </Field>
                            </div>
                          </>
                        )}
                      </div>
                      <div className="operation-note">
                        <Info size={16} />
                        <p>
                          {active === 'compress'
                            ? 'Lossless object optimization. Image-heavy PDFs may not get smaller; an already efficient file is returned unchanged.'
                            : active === 'sign'
                              ? 'Adds a signature image. This does not create a certificate-backed digital signature. Review the downloaded PDF before sharing.'
                              : active === 'compare'
                                ? 'Compares selectable text. Scans, images, fonts, and visual layout changes are not detected.'
                                : active === 'word'
                                  ? 'Creates a Word document from selectable text. Images, tables, and the original layout are not preserved.'
                                  : active === 'metadata'
                                    ? 'Metadata removal is not redaction or sanitization. Visible text, attachments, and other content are preserved.'
                                    : [
                                          'merge',
                                          'extract',
                                          'remove',
                                          'reorder',
                                          'resize',
                                          'split',
                                        ].includes(active)
                                      ? 'Creates a new document from pages. Bookmarks and interactive forms may not be retained. Changes invalidate existing digital signatures.'
                                      : active === 'flatten'
                                        ? 'Form values become permanent page content. Save an editable copy first. XFA forms are not supported.'
                                        : active === 'invoice'
                                          ? 'Amounts are rounded to two decimal places. Review invoice details and tax before sending.'
                                          : active === 'forms'
                                            ? 'Supports standard AcroForm fields. XFA and certificate signatures cannot be edited.'
                                            : active === 'text'
                                              ? 'Extracts selectable text. Use Recognize text (OCR) for English scans.'
                                              : 'Your original files stay untouched. Review the new document before sharing it.'}
                        </p>
                      </div>
                      <button
                        className={`primary run-button ${busy ? 'processing' : ''}`}
                        onClick={run}
                        disabled={busy || (!noFiles.includes(active) && !files.length)}
                      >
                        {busy ? (
                          <>
                            <span className="spinner" /> Working locally…
                          </>
                        ) : (
                          <>
                            {noFiles.includes(active) ? 'Create PDF' : 'Process documents'}
                            <ArrowRight size={16} />
                          </>
                        )}
                      </button>
                    </fieldset>
                    {busy && (
                      <button className="secondary" onClick={() => controller.current?.abort()}>
                        Cancel job
                      </button>
                    )}
                    <div aria-live="polite" className="status">
                      {status}
                    </div>
                    {error && (
                      <div className="error" role="alert">
                        <Info size={17} />
                        <p>{error}</p>
                      </div>
                    )}
                    {results.length > 0 && (
                      <section className="results">
                        <div className="step-title">
                          <CheckCircle2 size={24} />
                          <h2>Ready for the next chapter.</h2>
                          <button
                            className="secondary"
                            onClick={() =>
                              session.useOutputs(
                                results,
                                session.entries.filter((e) => e.selected).map((e) => e.id),
                              )
                            }
                          >
                            Continue with results
                          </button>
                          {results.length > 1 && (
                            <button className="secondary" onClick={downloadBundle} disabled={busy}>
                              <ArrowDownToLine size={15} /> Download ZIP
                            </button>
                          )}
                        </div>
                        {results.map((r, i) => (
                          <div className="result" key={i}>
                            <div className="result-row">
                              <FileText size={23} />
                              <div>
                                <strong>{r.name}</strong>
                                <small>{size(r.bytes.length)}</small>
                              </div>
                              <a className="secondary" href={r.url} download={r.name}>
                                <ArrowDownToLine size={15} /> Download
                              </a>
                            </div>
                            {r.summary &&
                              (['text', 'info', 'compare'].includes(active) ? (
                                <details>
                                  <summary>View report or extracted text</summary>
                                  <pre>{r.summary}</pre>
                                </details>
                              ) : (
                                <p className="caption">{r.summary}</p>
                              ))}
                          </div>
                        ))}
                      </section>
                    )}
                  </section>
                  {active === 'invoice' ? (
                    <aside className="invoice-summary" aria-label="Invoice summary">
                      <div className="panel-label">INVOICE SUMMARY</div>
                      <Receipt size={35} strokeWidth={1} />
                      <h3>{options.invoiceNumber || 'Your invoice'}</h3>
                      <div>
                        <span>Subtotal</span>
                        <strong>
                          {options.currency} {totals.subtotal.toFixed(2)}
                        </strong>
                      </div>
                      <div>
                        <span>Tax · {Number.isFinite(options.tax) ? options.tax : 0}%</span>
                        <strong>
                          {options.currency} {totals.tax.toFixed(2)}
                        </strong>
                      </div>
                      <div className="invoice-total">
                        <span>Total due</span>
                        <strong>
                          {options.currency} {totals.total.toFixed(2)}
                        </strong>
                      </div>
                      <p className="caption">
                        Details stay in this session. Download the PDF to keep your invoice.
                      </p>
                    </aside>
                  ) : !noFiles.includes(active) ? (
                    <Preview file={files[0]} />
                  ) : (
                    <aside className="writing-note" aria-label="Writing guide">
                      <BookOpen size={36} strokeWidth={1} />
                      <h3>
                        A little space
                        <br />
                        for your ideas.
                      </h3>
                      <p>
                        Use A4 or Letter paper. We’ll wrap your words and add pages as your document
                        grows.
                      </p>
                    </aside>
                  )}
                </div>
              )}
            </>
          )}
          <footer className="site-footer">
            <div className="footer-trust-card">
              <div className="footer-trust-main">
                <ShieldCheck size={20} />
                <div>
                  <strong>Yours. Always.</strong>
                  <p>File processing happens in your browser. Your documents stay with you.</p>
                </div>
              </div>
              <span className="footer-trust-badge">
                <span className="live-dot" /> LOCAL PROCESSING
              </span>
            </div>
            <div className="footer-bar">
              <span>
                <BookOpen size={15} />
                PrivatePDF <span className="footer-dot">·</span> Documents, thoughtfully handled.
              </span>
              <button className="text-button" onClick={() => help.current?.showModal()}>
                Privacy &amp; help <ArrowRight size={13} />
              </button>
            </div>
          </footer>
        </main>
        <CommandPalette
          open={paletteOpen}
          onClose={() => setPaletteOpen(false)}
          onSelectTool={(id) => openTool(id as ToolId)}
          onSelectPreset={(presetId) => {
            openTool(null);
            window.dispatchEvent(
              new CustomEvent('privatepdf-open-preset', { detail: presetId }),
            );
          }}
        />
      </div>
      <dialog ref={help} className="help-dialog" aria-labelledby="help-title">
        <button
          className="dialog-close icon-button"
          aria-label="Close help"
          onClick={() => help.current?.close()}
        >
          <X size={20} />
        </button>
        <div className="eyebrow">A NOTE ON PRIVACY</div>
        <h2 id="help-title">
          A workspace that respects
          <br />
          your documents.
        </h2>
        <p>
          The web toolkit reads and processes files in this browser. It has no file upload endpoint,
          analytics, or account requirement. PDF rendering assets are served by this app.
        </p>
        <h3>What is saved?</h3>
        <p>
          Theme, favorite tool IDs and explicitly saved workflow settings are stored on this device.
          Documents, signatures, invoice details and activity stay in session memory. Use Privacy
          center to clear files, saved settings or app caches. Back to all tools keeps your files
          open.
        </p>
        <h3>Working with business documents</h3>
        <p>
          Keep originals, review downloads, and check existing digital signatures after editing.
          Text conversion is not OCR. Image signatures are not cryptographic signatures. This
          workspace does not provide team accounts, shared storage, or cloud collaboration.
        </p>
        <h3>Need specialist tools?</h3>
        <p>
          The repository includes a separate Python toolkit for password protection, unlocking,
          permanent redaction, OCR, table extraction, and Office conversion. Run it locally using
          the README instructions. A hosted Streamlit instance processes files on its server.
        </p>
        <h3>Keyboard & batch tips</h3>
        <p>
          Press Ctrl/⌘ K to search. The tray holds up to 1,000 file references. PDF jobs allow 100
          MB combined. Arrange selected files and download results individually or together. Tools
          accept page ranges such as 1, 3-5. Encrypted PDFs must be unlocked before browser editing.
        </p>
        <button className="primary" onClick={() => help.current?.close()}>
          Back to the workspace <ArrowRight size={16} />
        </button>
      </dialog>
    </div>
  );
}
