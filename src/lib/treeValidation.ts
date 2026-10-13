import type {
  FamilyEvent,
  Gender,
  ParentChildLink,
  Partnership,
  Person,
  PersonId,
  TreeState,
} from '@/types';

const PHOTO_DATA_URL = /^data:image\/(png|jpeg|webp|gif);base64,[A-Za-z0-9+/=\s]+$/;

export interface NormalizeResult {
  tree: TreeState;
  /** Records and links dropped because they were broken */
  removed: number;
}

function isObject(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}

function str(v: unknown): string | undefined {
  return typeof v === 'string' ? v : undefined;
}

export function isSafePhotoDataUrl(url: string): boolean {
  return PHOTO_DATA_URL.test(url);
}

function normalizePerson(key: string, raw: unknown): Person | null {
  if (!isObject(raw)) return null;
  const gender =
    raw.gender === 'male' || raw.gender === 'female' ? (raw.gender as Gender) : undefined;
  const photo = str(raw.photoDataUrl);
  const person: Person = {
    id: key,
    firstName: str(raw.firstName) ?? '',
    lastName: str(raw.lastName) ?? '',
  };
  const optional = {
    nameSuffix: str(raw.nameSuffix),
    birthDate: str(raw.birthDate),
    deathDate: str(raw.deathDate),
    notes: str(raw.notes),
    gender,
    photoDataUrl: photo && isSafePhotoDataUrl(photo) ? photo : undefined,
  };
  for (const [k, v] of Object.entries(optional)) {
    if (v !== undefined) (person as unknown as Record<string, unknown>)[k] = v;
  }
  return person;
}

/** Drops the parent links that close a loop, keeping the first-seen ones */
function dropCycles(links: ParentChildLink[]): ParentChildLink[] {
  const parentsOf = new Map<PersonId, PersonId[]>();
  const reaches = (from: PersonId, target: PersonId): boolean => {
    const seen = new Set<PersonId>([from]);
    const stack = [from];
    while (stack.length) {
      const cur = stack.pop() as PersonId;
      if (cur === target) return true;
      for (const p of parentsOf.get(cur) ?? []) {
        if (!seen.has(p)) {
          seen.add(p);
          stack.push(p);
        }
      }
    }
    return false;
  };
  const kept: ParentChildLink[] = [];
  for (const link of links) {
    // Adding parent→child loops when the child is already an ancestor of the parent.
    if (reaches(link.parentId, link.childId)) continue;
    kept.push(link);
    const ps = parentsOf.get(link.childId) ?? [];
    ps.push(link.parentId);
    parentsOf.set(link.childId, ps);
  }
  return kept;
}

/**
 * Turn untrusted data (an imported JSON file or a stored row) into a consistent tree:
 * well-typed people, no dangling or duplicate links, no parent-child loops, safe photos.
 */
export function normalizeTree(raw: unknown): NormalizeResult {
  if (!isObject(raw) || !isObject(raw.persons)) {
    throw new Error('Invalid tree: "persons" must be an object');
  }
  let removed = 0;
  const persons: Record<PersonId, Person> = {};
  for (const [key, value] of Object.entries(raw.persons)) {
    const p = normalizePerson(key, value);
    if (p) persons[key] = p;
    else removed++;
  }

  const rawLinks = Array.isArray(raw.parentChild) ? raw.parentChild : [];
  const linkKeys = new Set<string>();
  const parentChild: ParentChildLink[] = [];
  for (const l of rawLinks) {
    const id = isObject(l) ? str(l.id) : undefined;
    const parentId = isObject(l) ? str(l.parentId) : undefined;
    const childId = isObject(l) ? str(l.childId) : undefined;
    const key = `${parentId}|${childId}`;
    if (
      !id ||
      !parentId ||
      !childId ||
      !persons[parentId] ||
      !persons[childId] ||
      linkKeys.has(key)
    ) {
      removed++;
      continue;
    }
    linkKeys.add(key);
    parentChild.push({ id, parentId, childId });
  }
  const acyclic = dropCycles(parentChild);
  removed += parentChild.length - acyclic.length;

  const rawPartners = Array.isArray(raw.partnerships) ? raw.partnerships : [];
  const pairKeys = new Set<string>();
  const partnerships: Partnership[] = [];
  for (const p of rawPartners) {
    const id = isObject(p) ? str(p.id) : undefined;
    const aId = isObject(p) ? str(p.aId) : undefined;
    const bId = isObject(p) ? str(p.bId) : undefined;
    const key = [aId, bId].sort().join('|');
    if (!id || !aId || !bId || aId === bId || !persons[aId] || !persons[bId] || pairKeys.has(key)) {
      removed++;
      continue;
    }
    pairKeys.add(key);
    partnerships.push({ id, aId, bId });
  }

  const rawEvents = Array.isArray(raw.events) ? raw.events : [];
  const events: FamilyEvent[] = [];
  for (const e of rawEvents) {
    const id = isObject(e) ? str(e.id) : undefined;
    const type = isObject(e) ? str(e.type) : undefined;
    const ids = isObject(e) && Array.isArray(e.personIds) ? e.personIds : [];
    const personIds = ids.filter((pid): pid is string => typeof pid === 'string' && !!persons[pid]);
    if (!id || !type || personIds.length === 0) {
      removed++;
      continue;
    }
    const event: FamilyEvent = { id, type, personIds };
    const date = str(e.date);
    const place = str(e.place);
    const description = str(e.description);
    if (date !== undefined) event.date = date;
    if (place !== undefined) event.place = place;
    if (description !== undefined) event.description = description;
    events.push(event);
  }

  return { tree: { persons, parentChild: acyclic, partnerships, events }, removed };
}
