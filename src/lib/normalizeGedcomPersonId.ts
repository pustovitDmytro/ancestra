import type { PersonId } from '@/types';

/** Accept GEDCOM xref forms `I30` or `@I30@` → internal person id. */
export function normalizeGedcomPersonId(raw: string): PersonId {
  const trimmed = raw.trim();
  if (trimmed.startsWith('@') && trimmed.endsWith('@')) {
    return trimmed.slice(1, -1);
  }
  return trimmed.replace(/^@|@$/g, '');
}
