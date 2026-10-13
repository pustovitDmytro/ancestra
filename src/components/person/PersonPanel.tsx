import { useEffect, useMemo, useRef, useState, type ChangeEvent } from 'react';
import { Silhouette } from '@/components/avatar/Silhouette';
import { TreeStats } from '@/components/stats/TreeStats';
import { compressImage } from '@/lib/image';
import { isAncestorOrSelf, personDisplayName } from '@/lib/treeOps';
import { useTreeStore } from '@/store/treeStore';
import type { Gender, Person, PersonId } from '@/types';

const SAVE_DELAY_MS = 400;

type TextField = 'firstName' | 'lastName' | 'nameSuffix' | 'birthDate' | 'deathDate' | 'notes';
type Draft = Record<TextField, string>;

const TEXT_FIELDS: TextField[] = ['firstName', 'lastName', 'nameSuffix', 'birthDate', 'deathDate', 'notes'];

function draftOf(p: Person): Draft {
  return {
    firstName: p.firstName,
    lastName: p.lastName,
    nameSuffix: p.nameSuffix ?? '',
    birthDate: p.birthDate ?? '',
    deathDate: p.deathDate ?? '',
    notes: p.notes ?? '',
  };
}

/** Store value for a field; `final` trims, live saves keep the space being typed */
function fieldValue(field: TextField, raw: string, final: boolean): string | undefined {
  const v = final ? raw.trim() : raw;
  if (field === 'firstName' || field === 'lastName') return v;
  return v.trim() ? v : undefined;
}

type Props = {
  personId: PersonId | null;
  onClose: () => void;
};

export function PersonPanel({ personId, onClose }: Props) {
  const tree = useTreeStore((s) => s.tree);
  const updatePerson = useTreeStore((s) => s.updatePerson);
  const deletePerson = useTreeStore((s) => s.deletePerson);
  const addParentChild = useTreeStore((s) => s.addParentChild);
  const removeParentChild = useTreeStore((s) => s.removeParentChild);
  const addPartnership = useTreeStore((s) => s.addPartnership);
  const removePartnership = useTreeStore((s) => s.removePartnership);
  const focusedId = useTreeStore((s) => s.focusedId);
  const focusLineage = useTreeStore((s) => s.focusLineage);
  const clearFocus = useTreeStore((s) => s.clearFocus);

  const person = personId ? tree.persons[personId] : null;

  const [draft, setDraft] = useState<Draft | null>(null);
  const [gender, setGender] = useState<Gender | ''>('');
  const fileRef = useRef<HTMLInputElement>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const dirty = useRef<{ id: PersonId; draft: Draft } | null>(null);
  /** What this panel last wrote, to tell our own saves from undo or other edits */
  const written = useRef<Draft | null>(null);

  const flush = (final: boolean) => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = null;
    const pending = dirty.current;
    if (!pending) return;
    if (final) dirty.current = null;
    const patch: Partial<Person> = {};
    for (const f of TEXT_FIELDS) {
      (patch as Record<TextField, string | undefined>)[f] = fieldValue(f, pending.draft[f], final);
    }
    written.current = { ...pending.draft };
    updatePerson(pending.id, patch, { coalesce: `edit:${pending.id}` });
  };
  const flushRef = useRef(flush);
  flushRef.current = flush;

  // Save what was typed when switching people or closing the panel.
  useEffect(() => () => flushRef.current(true), [personId]);

  useEffect(() => {
    if (!person) return;
    setGender(person.gender ?? '');
    const stored = draftOf(person);
    const ours = written.current;
    // Our own live save echoing back: keep the local text exactly as typed.
    const echo =
      dirty.current?.id === person.id &&
      ours !== null &&
      TEXT_FIELDS.every((f) => (fieldValue(f, ours[f], false) ?? '') === stored[f]);
    if (echo) {
      return;
    }
    written.current = null;
    setDraft(stored);
  }, [person]);

  const others = useMemo(
    () => Object.values(tree.persons).filter((p) => p.id !== personId),
    [tree.persons, personId]
  );

  const parentLinks = useMemo(
    () => tree.parentChild.filter((l) => l.childId === personId),
    [tree.parentChild, personId]
  );
  const childLinks = useMemo(
    () => tree.parentChild.filter((l) => l.parentId === personId),
    [tree.parentChild, personId]
  );
  const partnerLinks = useMemo(
    () =>
      tree.partnerships.filter((p) => p.aId === personId || p.bId === personId),
    [tree.partnerships, personId]
  );

  if (!personId || !person) {
    return (
      <aside className="hidden lg:flex w-[340px] shrink-0 border-l border-border bg-surface flex-col">
        <TreeStats />
        <div className="flex flex-1 flex-col justify-center p-6 text-center">
          <p className="text-sm text-ink-muted">Select a person on the tree to view and edit details.</p>
        </div>
      </aside>
    );
  }

  const current = draft ?? draftOf(person);

  const onField = (field: TextField, value: string) => {
    const next = { ...current, [field]: value };
    setDraft(next);
    dirty.current = { id: personId, draft: next };
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => flushRef.current(false), SAVE_DELAY_MS);
  };

  const field = (name: TextField) => ({
    value: current[name],
    onChange: (e: ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => onField(name, e.target.value),
    onBlur: () => flush(true),
  });

  const onGenderChange = (next: Gender | '') => {
    setGender(next);
    updatePerson(personId, { gender: next || undefined });
  };

  const onPhoto = (e: ChangeEvent<HTMLInputElement>) => {
    const f = e.target.files?.[0];
    e.target.value = '';
    if (!f || !personId) return;
    compressImage(f)
      .then((url) => updatePerson(personId, { photoDataUrl: url }))
      .catch((err) => {
        console.error(err);
        alert('Could not use this image. Pick a JPEG, PNG, WebP or GIF under 20 MB.');
      });
  };

  return (
    <aside className="w-full lg:w-[380px] shrink-0 border-l border-border bg-surface flex flex-col max-h-[calc(100vh-64px)] lg:max-h-none lg:min-h-[calc(100vh-64px)]">
      <TreeStats />
      <div className="flex items-start justify-between gap-2 p-4 border-b border-border">
        <div>
          <h2 className="text-lg font-semibold text-ink leading-tight">{personDisplayName(person)}</h2>
          <p className="text-xs text-ink-muted mt-1">Edits save automatically</p>
        </div>
        <button
          type="button"
          onClick={onClose}
          className="rounded-lg px-2 py-1 text-sm text-ink-muted hover:text-ink hover:bg-surface-muted transition"
        >
          Close
        </button>
      </div>

      <div className="flex-1 overflow-y-auto p-4 space-y-5">
        <div className="flex gap-3 items-start">
          <div className="h-20 w-20 shrink-0 overflow-hidden rounded-2xl bg-surface-muted border border-border">
            {person.photoDataUrl ? (
              <img src={person.photoDataUrl} alt="" className="h-full w-full object-cover" />
            ) : (
              <Silhouette gender={person.gender} className="h-full w-full text-ink-muted" />
            )}
          </div>
          <div className="flex flex-col gap-2">
            <button
              type="button"
              onClick={() => fileRef.current?.click()}
              className="rounded-xl border border-border bg-surface-muted px-3 py-2 text-sm hover:border-accent/50 transition"
            >
              Upload photo
            </button>
            {person.photoDataUrl && (
              <button
                type="button"
                onClick={() => updatePerson(personId, { photoDataUrl: undefined })}
                className="text-xs text-ink-muted hover:text-ink"
              >
                Remove photo
              </button>
            )}
            <input ref={fileRef} type="file" accept="image/*" className="hidden" onChange={onPhoto} />
          </div>
        </div>

        <div className="grid grid-cols-2 gap-3">
          <label className="block col-span-2 sm:col-span-1">
            <span className="text-xs font-medium text-ink-muted">First name</span>
            <input
              {...field('firstName')}
              className="mt-1 w-full rounded-xl border border-border bg-surface-muted px-3 py-2 text-sm outline-none focus:ring-2 focus:ring-accent/30"
            />
          </label>
          <label className="block col-span-2 sm:col-span-1">
            <span className="text-xs font-medium text-ink-muted">Last name</span>
            <input
              {...field('lastName')}
              className="mt-1 w-full rounded-xl border border-border bg-surface-muted px-3 py-2 text-sm outline-none focus:ring-2 focus:ring-accent/30"
            />
          </label>
          <label className="block col-span-2 sm:col-span-1">
            <span className="text-xs font-medium text-ink-muted">Suffix</span>
            <input
              {...field('nameSuffix')}
              placeholder="e.g. Jr"
              className="mt-1 w-full rounded-xl border border-border bg-surface-muted px-3 py-2 text-sm outline-none focus:ring-2 focus:ring-accent/30"
            />
          </label>
          <div className="hidden sm:block" />
          <label className="block">
            <span className="text-xs font-medium text-ink-muted">Birth</span>
            <input
              {...field('birthDate')}
              placeholder="e.g. 1924"
              className="mt-1 w-full rounded-xl border border-border bg-surface-muted px-3 py-2 text-sm outline-none focus:ring-2 focus:ring-accent/30"
            />
          </label>
          <label className="block">
            <span className="text-xs font-medium text-ink-muted">Death</span>
            <input
              {...field('deathDate')}
              placeholder="optional"
              className="mt-1 w-full rounded-xl border border-border bg-surface-muted px-3 py-2 text-sm outline-none focus:ring-2 focus:ring-accent/30"
            />
          </label>
          <div className="col-span-2">
            <span className="text-xs font-medium text-ink-muted">Gender</span>
            <div className="mt-1 inline-flex rounded-xl border border-border bg-surface-muted p-0.5 text-sm">
              {([
                ['', 'Unknown'],
                ['male', 'Male'],
                ['female', 'Female'],
              ] as Array<[Gender | '', string]>).map(([value, label]) => {
                const active = gender === value;
                return (
                  <button
                    key={value || 'unknown'}
                    type="button"
                    onClick={() => onGenderChange(value)}
                    className={[
                      'rounded-lg px-3 py-1.5 transition',
                      active
                        ? 'bg-surface text-ink shadow-sm'
                        : 'text-ink-muted hover:text-ink',
                    ].join(' ')}
                  >
                    {label}
                  </button>
                );
              })}
            </div>
          </div>
        </div>

        <label className="block">
          <span className="text-xs font-medium text-ink-muted">Notes</span>
          <textarea
            {...field('notes')}
            rows={4}
            className="mt-1 w-full rounded-xl border border-border bg-surface-muted px-3 py-2 text-sm outline-none focus:ring-2 focus:ring-accent/30 resize-y min-h-[96px]"
          />
        </label>

        <section>
          <h3 className="text-xs font-semibold uppercase tracking-wide text-ink-muted mb-2">Parents</h3>
          <ul className="space-y-2">
            {parentLinks.map((l) => {
              const p = tree.persons[l.parentId];
              if (!p) return null;
              return (
                <li
                  key={l.id}
                  className="flex items-center justify-between rounded-xl border border-border px-3 py-2 text-sm"
                >
                  <span className="truncate">{personDisplayName(p)}</span>
                  <button
                    type="button"
                    className="text-xs text-red-600/80 hover:underline dark:text-red-400"
                    onClick={() => removeParentChild(l.id)}
                  >
                    Remove
                  </button>
                </li>
              );
            })}
          </ul>
          <AddRelation
            label="Add parent"
            options={others.filter((o) => !isAncestorOrSelf(tree, personId, o.id))}
            onPick={(id) => addParentChild(id, personId)}
          />
        </section>

        <section>
          <h3 className="text-xs font-semibold uppercase tracking-wide text-ink-muted mb-2">Children</h3>
          <ul className="space-y-2">
            {childLinks.map((l) => {
              const c = tree.persons[l.childId];
              if (!c) return null;
              return (
                <li
                  key={l.id}
                  className="flex items-center justify-between rounded-xl border border-border px-3 py-2 text-sm"
                >
                  <span className="truncate">{personDisplayName(c)}</span>
                  <button
                    type="button"
                    className="text-xs text-red-600/80 hover:underline dark:text-red-400"
                    onClick={() => removeParentChild(l.id)}
                  >
                    Remove
                  </button>
                </li>
              );
            })}
          </ul>
          <AddRelation
            label="Add child"
            options={others.filter((o) => !isAncestorOrSelf(tree, o.id, personId))}
            onPick={(id) => addParentChild(personId, id)}
          />
        </section>

        <section>
          <h3 className="text-xs font-semibold uppercase tracking-wide text-ink-muted mb-2">Partners</h3>
          <ul className="space-y-2">
            {partnerLinks.map((l) => {
              const oid = l.aId === personId ? l.bId : l.aId;
              const p = tree.persons[oid];
              if (!p) return null;
              return (
                <li
                  key={l.id}
                  className="flex items-center justify-between rounded-xl border border-border px-3 py-2 text-sm"
                >
                  <span className="truncate">{personDisplayName(p)}</span>
                  <button
                    type="button"
                    className="text-xs text-red-600/80 hover:underline dark:text-red-400"
                    onClick={() => removePartnership(l.id)}
                  >
                    Remove
                  </button>
                </li>
              );
            })}
          </ul>
          <AddRelation
            label="Link partner"
            options={others.filter(
              (o) =>
                !partnerLinks.some(
                  (l) => l.aId === o.id || l.bId === o.id
                )
            )}
            onPick={(id) => addPartnership(personId, id)}
          />
        </section>

        {focusedId === personId ? (
          <button
            type="button"
            onClick={clearFocus}
            className="w-full rounded-xl border border-accent/40 bg-accent/5 px-3 py-2 text-sm text-accent hover:bg-accent/10 transition"
          >
            Show full tree
          </button>
        ) : (
          <button
            type="button"
            onClick={() => focusLineage(personId)}
            className="w-full rounded-xl border border-accent/40 bg-accent/5 px-3 py-2 text-sm text-accent hover:bg-accent/10 transition"
          >
            View only this lineage
          </button>
        )}

        <button
          type="button"
          onClick={() => {
            if (confirm('Delete this person and their relationship links?')) {
              deletePerson(personId);
              onClose();
            }
          }}
          className="w-full rounded-xl border border-red-500/30 bg-red-500/5 px-3 py-2 text-sm text-red-700 dark:text-red-400 hover:bg-red-500/10 transition"
        >
          Delete person
        </button>
      </div>
    </aside>
  );
}

function AddRelation({
  label,
  options,
  onPick,
}: {
  label: string;
  options: { id: string; firstName: string; lastName: string }[];
  onPick: (id: string) => void;
}) {
  const [val, setVal] = useState('');
  return (
    <div className="mt-2 flex gap-2 items-center">
      <select
        value={val}
        onChange={(e) => setVal(e.target.value)}
        className="flex-1 min-w-0 rounded-xl border border-border bg-surface-muted px-2 py-2 text-sm outline-none"
      >
        <option value="">{label}…</option>
        {options.map((o) => (
          <option key={o.id} value={o.id}>
            {personDisplayName(o)}
          </option>
        ))}
      </select>
      <button
        type="button"
        disabled={!val}
        onClick={() => {
          if (val) {
            onPick(val);
            setVal('');
          }
        }}
        className="shrink-0 rounded-xl bg-accent px-3 py-2 text-sm text-white disabled:opacity-40 transition hover:bg-accent-hover"
      >
        Add
      </button>
    </div>
  );
}
