import { normalizeGedcomPersonId } from '@/lib/normalizeGedcomPersonId';
import type { PersonId, TreeState } from '@/types';

/** Map a GEDCOM INDI xref (I30 / @I30@) or internal id to `PersonId`. */
export function resolveGedcomPersonId(tree: TreeState, ref: string): PersonId | undefined {
  const key = normalizeGedcomPersonId(ref);
  if (tree.persons[key]) return key;
  for (const p of Object.values(tree.persons)) {
    if (p.gedcomXref === key) return p.id;
  }
  return undefined;
}
