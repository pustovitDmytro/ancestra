import type { PersonId, TreeState } from '@/types';

/** People with a death date or any DEAT record — GEDCOM often marks a death without a date */
export function deceasedPersonIds(tree: TreeState): Set<PersonId> {
  const ids = new Set<PersonId>();
  for (const p of Object.values(tree.persons)) if (p.deathDate?.trim()) ids.add(p.id);
  for (const e of tree.events ?? []) {
    if (e.type === 'DEAT' && e.personIds.length === 1) ids.add(e.personIds[0]!);
  }
  return ids;
}

export interface TreeStats {
  total: number;
  living: number;
  deceased: number;
}

export function computeTreeStats(tree: TreeState): TreeStats {
  const total = Object.keys(tree.persons).length;
  const deceased = [...deceasedPersonIds(tree)].filter((id) => tree.persons[id]).length;
  return { total, living: total - deceased, deceased };
}
