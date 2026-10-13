import { createId } from '@/lib/id';
import type { FamilyEvent, Person, PersonId, TreeState } from '@/types';
import { emptyTree } from '@/types';

export function cloneTree(t: TreeState): TreeState {
  return structuredClone(t);
}

export function addPersonOp(
  tree: TreeState,
  partial: Partial<Omit<Person, 'id'>> & Pick<Person, 'firstName' | 'lastName'>
): PersonId {
  const id = createId('p');
  tree.persons[id] = {
    id,
    firstName: partial.firstName,
    lastName: partial.lastName,
    nameSuffix: partial.nameSuffix,
    birthDate: partial.birthDate,
    deathDate: partial.deathDate,
    notes: partial.notes,
    gender: partial.gender,
    photoDataUrl: partial.photoDataUrl,
  };
  syncPersonDateEventsOp(tree, id);
  return id;
}

const DATE_EVENT_FIELDS = [
  ['BIRT', 'birthDate'],
  ['DEAT', 'deathDate'],
] as const;

/**
 * Mirror a person's birth/death dates into their single-person BIRT/DEAT events.
 * `repairOnly` never removes or blanks an event: load-time data may hold dated
 * events the person fields don't reflect.
 */
export function syncPersonDateEventsOp(
  tree: TreeState,
  id: PersonId,
  { repairOnly = false }: { repairOnly?: boolean } = {}
): void {
  const person = tree.persons[id];
  if (!person) return;
  tree.events ??= [];
  for (const [type, field] of DATE_EVENT_FIELDS) {
    const date = person[field]?.trim() || undefined;
    if (repairOnly && !date) continue;
    const own = (e: FamilyEvent) =>
      e.type === type && e.personIds.length === 1 && e.personIds[0] === id;
    if (date && tree.events.some((e) => own(e) && e.date === date)) continue;
    const idx = tree.events.findIndex(own);
    const event = idx === -1 ? undefined : tree.events[idx];
    if (event) {
      if (event.date === date) continue;
      // A dateless event with no place or description carries nothing worth keeping.
      if (!date && !event.place && !event.description) tree.events.splice(idx, 1);
      else event.date = date;
    } else if (date) {
      // Same id as the familyEvents backfill: these events are derived, not imported.
      const derivedId = `legacy-${type.toLowerCase()}-${id}`;
      const taken = tree.events.some((e) => e.id === derivedId);
      tree.events.push({ id: taken ? createId('ev') : derivedId, type, date, personIds: [id] });
    }
  }
}

export function removePersonOp(tree: TreeState, id: PersonId): boolean {
  if (!tree.persons[id]) return false;
  delete tree.persons[id];
  tree.parentChild = tree.parentChild.filter((l) => l.parentId !== id && l.childId !== id);
  tree.partnerships = tree.partnerships.filter((p) => p.aId !== id && p.bId !== id);
  tree.events = (tree.events ?? [])
    .map((event) => ({
      ...event,
      personIds: event.personIds.filter((pid) => pid !== id),
    }))
    .filter((event) => event.personIds.length > 0);
  return true;
}

/** True when `ancestorId` is `personId` itself or reachable from it through parent links */
export function isAncestorOrSelf(
  tree: TreeState,
  ancestorId: PersonId,
  personId: PersonId
): boolean {
  if (ancestorId === personId) return true;
  const parentsOf = new Map<PersonId, PersonId[]>();
  for (const l of tree.parentChild) {
    const ps = parentsOf.get(l.childId) ?? [];
    ps.push(l.parentId);
    parentsOf.set(l.childId, ps);
  }
  const seen = new Set<PersonId>([personId]);
  const queue = [personId];
  while (queue.length) {
    const cur = queue.pop() as PersonId;
    for (const p of parentsOf.get(cur) ?? []) {
      if (p === ancestorId) return true;
      if (!seen.has(p)) {
        seen.add(p);
        queue.push(p);
      }
    }
  }
  return false;
}

export function addParentChildOp(tree: TreeState, parentId: PersonId, childId: PersonId): boolean {
  if (!tree.persons[parentId] || !tree.persons[childId]) return false;
  // A child that is already an ancestor of the parent would close a loop.
  if (isAncestorOrSelf(tree, childId, parentId)) return false;
  const exists = tree.parentChild.some((l) => l.parentId === parentId && l.childId === childId);
  if (exists) return false;
  tree.parentChild.push({
    id: createId('pc'),
    parentId,
    childId,
  });
  return true;
}

export function removeParentChildOp(tree: TreeState, linkId: string): boolean {
  const before = tree.parentChild.length;
  tree.parentChild = tree.parentChild.filter((l) => l.id !== linkId);
  return tree.parentChild.length !== before;
}

export function addPartnershipOp(tree: TreeState, aId: PersonId, bId: PersonId): boolean {
  if (aId === bId) return false;
  if (!tree.persons[aId] || !tree.persons[bId]) return false;
  const exists = tree.partnerships.some(
    (p) => (p.aId === aId && p.bId === bId) || (p.aId === bId && p.bId === aId)
  );
  if (exists) return false;
  tree.partnerships.push({ id: createId('ps'), aId, bId });
  return true;
}

export function removePartnershipOp(tree: TreeState, linkId: string): boolean {
  const before = tree.partnerships.length;
  tree.partnerships = tree.partnerships.filter((p) => p.id !== linkId);
  return tree.partnerships.length !== before;
}

export function personDisplayName(p: Person): string {
  const t = [p.firstName, p.lastName, p.nameSuffix]
    .filter((s) => s?.trim())
    .join(' ')
    .trim();
  return t || 'Unnamed';
}

export function isTreeEmpty(t: TreeState): boolean {
  return Object.keys(t.persons).length === 0;
}

export function computeLineage(tree: TreeState, rootId: PersonId): Set<PersonId> {
  const lineage = new Set<PersonId>();
  if (!tree.persons[rootId]) return lineage;
  lineage.add(rootId);
  const parentsOf = new Map<PersonId, PersonId[]>();
  const childrenOf = new Map<PersonId, PersonId[]>();
  for (const rel of tree.parentChild) {
    const ps = parentsOf.get(rel.childId) ?? [];
    ps.push(rel.parentId);
    parentsOf.set(rel.childId, ps);
    const cs = childrenOf.get(rel.parentId) ?? [];
    cs.push(rel.childId);
    childrenOf.set(rel.parentId, cs);
  }
  const upQueue = [rootId];
  while (upQueue.length) {
    const cur = upQueue.shift() as PersonId;
    for (const p of parentsOf.get(cur) ?? []) {
      if (!lineage.has(p)) {
        lineage.add(p);
        upQueue.push(p);
      }
    }
  }
  const downQueue = [rootId];
  while (downQueue.length) {
    const cur = downQueue.shift() as PersonId;
    for (const c of childrenOf.get(cur) ?? []) {
      if (!lineage.has(c)) {
        lineage.add(c);
        downQueue.push(c);
      }
    }
  }
  return lineage;
}

export function filterTreeToIds(tree: TreeState, ids: Set<PersonId>): TreeState {
  if (ids.size === 0) return emptyTree();
  const next = emptyTree();
  for (const id of ids) {
    const p = tree.persons[id];
    if (p) next.persons[id] = p;
  }
  next.parentChild = tree.parentChild.filter((l) => ids.has(l.parentId) && ids.has(l.childId));
  next.partnerships = tree.partnerships.filter((l) => ids.has(l.aId) && ids.has(l.bId));
  next.events = (tree.events ?? []).filter((event) => event.personIds.every((pid) => ids.has(pid)));
  return next;
}

const ROMAN_TABLE: Array<[string, number]> = [
  ['M', 1000],
  ['CM', 900],
  ['D', 500],
  ['CD', 400],
  ['C', 100],
  ['XC', 90],
  ['L', 50],
  ['XL', 40],
  ['X', 10],
  ['IX', 9],
  ['V', 5],
  ['IV', 4],
  ['I', 1],
];

export function toRoman(n: number): string {
  if (!Number.isFinite(n) || n <= 0) return '';
  let value = Math.floor(n);
  let out = '';
  for (const [glyph, weight] of ROMAN_TABLE) {
    while (value >= weight) {
      out += glyph;
      value -= weight;
    }
  }
  return out;
}
