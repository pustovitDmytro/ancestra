import { useEffect, useId, useRef, useState } from 'react';
import { buildInfo, buildLabel, buildRows, formatCopyText } from '@/lib/buildInfo';

export function AboutButton() {
  const [open, setOpen] = useState(false);
  const [copied, setCopied] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const popoverId = useId();
  const rows = buildRows(buildInfo);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    const onPointer = (e: MouseEvent) => {
      const root = rootRef.current;
      if (root && !root.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener('keydown', onKey);
    document.addEventListener('mousedown', onPointer);
    return () => {
      document.removeEventListener('keydown', onKey);
      document.removeEventListener('mousedown', onPointer);
    };
  }, [open]);

  useEffect(() => {
    if (!copied) return;
    const t = window.setTimeout(() => setCopied(false), 2000);
    return () => window.clearTimeout(t);
  }, [copied]);

  const onCopy = async () => {
    try {
      await navigator.clipboard.writeText(formatCopyText(buildInfo));
      setCopied(true);
    } catch (err) {
      console.error(err);
    }
  };

  return (
    <div ref={rootRef} className="relative">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className="rounded-xl border border-border bg-surface-muted px-3 py-2 text-sm font-medium text-ink transition hover:border-accent/50 hover:bg-surface"
        aria-label="About"
        aria-expanded={open}
        aria-controls={popoverId}
      >
        ⓘ
      </button>
      {open && (
        <div
          id={popoverId}
          role="dialog"
          aria-label="About Ancestra"
          className="absolute right-0 top-full z-30 mt-2 w-[min(18rem,calc(100vw-2rem))] rounded-2xl border border-border bg-surface p-4 shadow-soft-lg"
        >
          <p className="text-sm font-semibold text-ink">Ancestra</p>
          <p className="mt-0.5 text-xs text-ink-muted leading-snug">
            Private family trees in your browser
          </p>
          <p className="mt-2 text-[11px] text-ink-muted font-mono truncate" title={buildLabel}>
            {buildLabel}
          </p>
          <dl className="mt-3 space-y-2 border-t border-border pt-3">
            {rows.map(({ title, value }) => (
              <div key={title} className="flex justify-between gap-3 text-xs">
                <dt className="text-ink-muted shrink-0">{title}</dt>
                <dd className="text-ink font-mono text-right break-all">{value}</dd>
              </div>
            ))}
          </dl>
          <button
            type="button"
            onClick={() => void onCopy()}
            className="mt-4 w-full rounded-xl border border-border bg-surface-muted px-3 py-2 text-xs font-medium hover:border-accent/40 transition"
          >
            {copied ? 'Copied' : 'Copy'}
          </button>
        </div>
      )}
    </div>
  );
}
