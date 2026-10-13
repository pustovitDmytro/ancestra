import { useEffect, useRef } from 'react';
import { saveTree } from '@/db';
import { useTreeStore } from '@/store/treeStore';
import type { TreeState } from '@/types';

const DEBOUNCE_MS = 250;
const LOCK_NAME = 'ancestra-writer';

function saveErrorMessage(err: unknown): string {
  const name = err instanceof Error || err instanceof DOMException ? err.name : '';
  if (name === 'QuotaExceededError' || /quota/i.test(String(err))) {
    return 'Storage is full — your latest changes are not saved. Export your tree as JSON.';
  }
  return 'Could not save your latest changes. Export your tree as JSON to keep them.';
}

/** Hold the writer lock for the page's lifetime; a second tab gets read-only access */
function useWriterLock(): void {
  const hydrated = useTreeStore((s) => s.hydrated);
  useEffect(() => {
    if (!hydrated || !navigator.locks) return;
    const release = new AbortController();
    // Deferred so a StrictMode mount-unmount-mount asks for the lock only once.
    const timer = setTimeout(() => {
      navigator.locks
        .request(LOCK_NAME, { ifAvailable: true }, (lock) => {
          if (release.signal.aborted) return undefined;
          if (!lock) {
            useTreeStore
              .getState()
              .setPersistence(
                'readonly',
                'Ancestra is open in another tab. Changes here are not saved — close the other tab and reload.'
              );
            return undefined;
          }
          return new Promise<void>((resolve) =>
            release.signal.addEventListener('abort', () => resolve())
          );
        })
        .catch((err) => console.error(err));
    }, 0);
    return () => {
      clearTimeout(timer);
      release.abort();
    };
  }, [hydrated]);
}

export function usePersistence(): void {
  const hydrated = useTreeStore((s) => s.hydrated);
  const tree = useTreeStore((s) => s.tree);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const pending = useRef<TreeState | null>(null);
  const flushRef = useRef<() => void>(() => {});

  useWriterLock();

  useEffect(() => {
    const flush = () => {
      if (timer.current) clearTimeout(timer.current);
      timer.current = null;
      const data = pending.current;
      pending.current = null;
      const { persistence, setPersistence } = useTreeStore.getState();
      if (!data || (persistence !== 'ok' && persistence !== 'error')) return;
      saveTree(data)
        .then(() => {
          if (useTreeStore.getState().persistence === 'error') setPersistence('ok');
        })
        .catch((err) => {
          console.error(err);
          setPersistence('error', saveErrorMessage(err));
        });
    };
    const onHide = () => {
      if (document.visibilityState === 'hidden') flush();
    };
    window.addEventListener('pagehide', flush);
    document.addEventListener('visibilitychange', onHide);
    flushRef.current = flush;
    return () => {
      window.removeEventListener('pagehide', flush);
      document.removeEventListener('visibilitychange', onHide);
      flush();
    };
  }, []);

  useEffect(() => {
    if (!hydrated) return;
    pending.current = tree;
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => flushRef.current(), DEBOUNCE_MS);
  }, [tree, hydrated]);
}
