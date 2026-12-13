'use client';
import { createContext, useContext, useState, useCallback, useRef, type ReactNode } from 'react';
import { detectType } from '@/lib/engines/detection';
import type { WorkspaceFile, EngineOutput } from '@/lib/platform/types';

type SessionValue = {
  entries: WorkspaceFile[];
  importingCount: number;
  add: (files: File[], source?: WorkspaceFile['source'], parentIds?: string[]) => Promise<void>;
  select: (id: string) => void;
  remove: (id: string) => void;
  rename: (id: string, name: string) => void;
  clear: () => void;
  replaceSelection: (files: File[]) => void;
  useOutputs: (outputs: EngineOutput[], parentIds?: string[]) => Promise<void>;
  undo: () => void;
  redo: () => void;
  canUndo: boolean;
  canRedo: boolean;
  selectAll: (selected: boolean) => void;
};

const SessionContext = createContext<SessionValue | null>(null);

export const useSession = () => {
  const value = useContext(SessionContext);
  if (!value) throw new Error('Workspace session is missing.');
  return value;
};

export function SessionProvider({ children }: { children: ReactNode }) {
  const [entries, setEntries] = useState<WorkspaceFile[]>([]),
    [importingCount, setImportingCount] = useState(0),
    current = useRef<WorkspaceFile[]>([]);
  const importGeneration = useRef(0);
  const [past, setPast] = useState<string[][]>([]),
    [future, setFuture] = useState<string[][]>([]);

  const commit = useCallback((value: WorkspaceFile[]) => {
    current.current = value;
    setEntries(value);
  }, []);

  const report = (message: string) =>
    window.dispatchEvent(new CustomEvent('privatepdf-error', { detail: message }));

  const add = useCallback(
    async (files: File[], source: WorkspaceFile['source'] = 'local', parentIds: string[] = []) => {
      const generation = importGeneration.current;
      if (files.length > 1000) throw new Error('Import at most 1,000 files at a time.');
      if (current.current.length + files.length > 1000)
        throw new Error('Workspace limit is 1,000 files. Remove completed files first.');

      setImportingCount((n) => n + files.length);
      try {
        const incoming: WorkspaceFile[] = [];
        const CHUNK_SIZE = 16;
        for (let i = 0; i < files.length; i += CHUNK_SIZE) {
          const chunk = files.slice(i, i + CHUNK_SIZE);
          const processed = await Promise.all(
            chunk.map(async (file) => {
              if (!file.size) throw new Error(`${file.name} is empty.`);
              if (file.size > 100 * 1048576) throw new Error(`${file.name} exceeds 100 MB.`);
              const header = new Uint8Array(await file.slice(0, 65536).arrayBuffer());
              if (generation !== importGeneration.current)
                throw new DOMException(
                  'File import cancelled when workspace was cleared.',
                  'AbortError',
                );
              const type = detectType(header, file.name);
              return {
                id: crypto.randomUUID(),
                file: new File([file], file.name, { type, lastModified: file.lastModified }),
                source,
                parentIds,
                selected: true,
              } satisfies WorkspaceFile;
            }),
          );
          incoming.push(...processed);
        }
        if (generation !== importGeneration.current)
          throw new DOMException('File import cancelled when workspace was cleared.', 'AbortError');
        commit([...current.current, ...incoming]);
      } finally {
        setImportingCount((n) => Math.max(0, n - files.length));
      }
    },
    [commit],
  );

  const replaceSelection = useCallback(
    (files: File[]) => {
      const next = current.current.map((e) => ({ ...e, selected: files.includes(e.file) }));
      for (const file of files)
        if (!next.some((e) => e.file === file))
          next.push({
            id: crypto.randomUUID(),
            file,
            selected: true,
            source: 'local',
            parentIds: [],
          });
      if (next.length > 1000) {
        report('Workspace limit is 1,000 files.');
        return;
      }
      const order = new Map(files.map((f, i) => [f, i]));
      commit(next.sort((a, b) => (order.get(a.file) ?? 10000) - (order.get(b.file) ?? 10000)));
    },
    [commit],
  );

  const useOutputs = useCallback(
    async (outputs: EngineOutput[], parentIds: string[] = []) => {
      if (
        current.current.length + outputs.length > 1000 ||
        outputs.reduce((n, o) => n + o.bytes.length, 0) > 256 * 1048576
      ) {
        report(
          'Too many results or over 256 MB. Download or remove completed files before continuing.',
        );
        return;
      }
      const before = current.current.filter((e) => e.selected).map((e) => e.id);
      setPast((p) => [...p, before].slice(-20));
      setFuture([]);
      const added = outputs.map((o) => ({
        id: crypto.randomUUID(),
        file: new File([o.bytes as BlobPart], o.name, {
          type: detectType(o.bytes, o.name),
        }),
        selected: true,
        source: 'output' as const,
        parentIds,
      }));
      commit([...current.current.map((e) => ({ ...e, selected: false })), ...added]);
    },
    [commit],
  );

  const selectedIds = () => current.current.filter((e) => e.selected).map((e) => e.id);
  const restore = (ids: string[]) =>
    commit(current.current.map((e) => ({ ...e, selected: ids.includes(e.id) })));

  return (
    <SessionContext.Provider
      value={{
        entries,
        importingCount,
        add,
        replaceSelection,
        useOutputs,
        select: (id) =>
          commit(current.current.map((e) => (e.id === id ? { ...e, selected: !e.selected } : e))),
        selectAll: (selected) => commit(current.current.map((e) => ({ ...e, selected }))),
        remove: (id) => commit(current.current.filter((e) => e.id !== id)),
        rename: (id, name) =>
          commit(
            current.current.map((e) =>
              e.id === id
                ? {
                    ...e,
                    file: new File([e.file], name.replace(/[<>:"/\\|?*\x00-\x1f]/g, '_'), {
                      type: e.file.type,
                    }),
                  }
                : e,
            ),
          ),
        clear: () => {
          importGeneration.current++;
          commit([]);
          setPast([]);
          setFuture([]);
          setImportingCount(0);
          window.dispatchEvent(new Event('privatepdf-clear'));
        },
        canUndo: past.length > 0,
        canRedo: future.length > 0,
        undo: () => {
          const ids = past.at(-1);
          if (!ids) return;
          const before = selectedIds();
          setFuture((f) => [...f, before]);
          setPast((p) => p.slice(0, -1));
          restore(ids);
        },
        redo: () => {
          const ids = future.at(-1);
          if (!ids) return;
          const before = selectedIds();
          setPast((p) => [...p, before]);
          setFuture((f) => f.slice(0, -1));
          restore(ids);
        },
      }}
    >
      {children}
    </SessionContext.Provider>
  );
}
