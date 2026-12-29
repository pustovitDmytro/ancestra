import { useTreeStore } from '@/store/treeStore';

export function PersistenceBanner() {
  const persistence = useTreeStore((s) => s.persistence);
  const message = useTreeStore((s) => s.persistenceMessage);
  const setPersistence = useTreeStore((s) => s.setPersistence);

  if (!message) return null;
  const notice = persistence === 'ok';

  return (
    <div
      role={notice ? 'status' : 'alert'}
      className={[
        'flex items-center justify-between gap-3 border-b px-4 py-2 text-sm md:px-6',
        notice
          ? 'border-border bg-surface-muted text-ink'
          : 'border-red-500/30 bg-red-500/10 text-red-800 dark:text-red-300',
      ].join(' ')}
    >
      <span>{message}</span>
      {notice && (
        <button
          type="button"
          onClick={() => setPersistence('ok')}
          className="shrink-0 rounded-lg px-2 py-1 text-xs text-ink-muted hover:text-ink"
        >
          Dismiss
        </button>
      )}
    </div>
  );
}
