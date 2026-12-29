import type { Person, PersonId, TreeState } from '@/types';

/** Portrait node: circle + label below (see PersonNode) */
export const NODE_W = 128;
/** Row pitch — vertical gap between generations uses this, not the handle position. */
export const NODE_H = 160;
/** Collateral relatives (siblings/cousins) use the same footprint as spine nodes. */
export const COLLATERAL_NODE_W = NODE_W;
export const COLLATERAL_NODE_H = NODE_H;

/** Gap below the parent handle before the horizontal marriage bar. */
export const MARRIAGE_BAR_DROP = 24;
/** Y offset from node.position.y to the bottom handle (under birth year). */
export const NODE_ANCHOR_BOTTOM = 138;
/** Y offset from node.position.y to the top handle. */
export const NODE_ANCHOR_TOP = 4;
export const COLLATERAL_ANCHOR_BOTTOM = NODE_ANCHOR_BOTTOM;
export const COLLATERAL_ANCHOR_TOP = NODE_ANCHOR_TOP;

/** Gap between a spine node and the first collateral relative beside it */
const COLLATERAL_GAP = 36;
/** Horizontal gap between collateral sibling blocks; matches the row gap the overlap pass keeps */
const COLLATERAL_SIB_GAP = 36;
/** Horizontal gap between unrelated root subtrees */
const FAMILY_GAP = 96;
/** Vertical gap between generations */
const GAP_Y = 136;
/** Gap between two partners side-by-side */
export const PARTNER_GAP = 24;

export interface LayoutPosition {
  x: number;
  y: number;
}

/** Places where a tree itself rules out a layout invariant */
export interface LayoutDiagnostics {
  /** Direct ancestors of both proband parents (pedigree collapse) */
  sharedAncestry: Set<PersonId>;
  /** Partners kept on different rows because one descends from the other's line */
  crossGenerationMarriages: Array<[PersonId, PersonId]>;
  /** A sibling of each partner in a spine couple married to each other: no fan side fits both */
  intermarriedSiblings: Array<[PersonId, PersonId]>;
}

export interface FamilyGroupLayout {
  id: string;
  parents: PersonId[];
  children: PersonId[];
  generation: number;
  x: number;
  y: number;
  /** True when this unit connects proband's direct ancestral line */
  onSpine?: boolean;
}

interface FamilyUnit {
  id: string;
  parents: PersonId[];
  children: PersonId[];
}

function unitKey(parents: PersonId[]): string {
  return `f:${[...parents].sort().join('|')}`;
}

interface TreeIndex {
  parents: Map<PersonId, PersonId[]>;
  children: Map<PersonId, PersonId[]>;
  partners: Map<PersonId, PersonId[]>;
  siblings: Map<PersonId, PersonId[]>;
}

/** Relationship lookups built once per tree; trees are never mutated in place */
const treeIndexes = new WeakMap<TreeState, TreeIndex>();

function indexOf(tree: TreeState): TreeIndex {
  let index = treeIndexes.get(tree);
  if (index) return index;
  const push = (map: Map<PersonId, PersonId[]>, key: PersonId, value: PersonId) => {
    const list = map.get(key);
    if (!list) map.set(key, [value]);
    else if (!list.includes(value)) list.push(value);
  };
  const parents = new Map<PersonId, PersonId[]>();
  const children = new Map<PersonId, PersonId[]>();
  for (const pc of tree.parentChild) {
    if (!tree.persons[pc.parentId] || !tree.persons[pc.childId]) continue;
    push(parents, pc.childId, pc.parentId);
    push(children, pc.parentId, pc.childId);
  }
  const partners = new Map<PersonId, PersonId[]>();
  for (const ps of tree.partnerships) {
    if (!tree.persons[ps.aId] || !tree.persons[ps.bId]) continue;
    partners.set(ps.aId, [...(partners.get(ps.aId) ?? []), ps.bId]);
    partners.set(ps.bId, [...(partners.get(ps.bId) ?? []), ps.aId]);
  }
  for (const list of children.values()) list.sort((a, b) => siblingOrder(tree, a, b));
  const siblings = new Map<PersonId, PersonId[]>();
  for (const [child, ps] of parents) {
    const out = new Set<PersonId>();
    for (const p of ps) for (const c of children.get(p) ?? []) if (c !== child) out.add(c);
    siblings.set(
      child,
      [...out].sort((a, b) => siblingOrder(tree, a, b))
    );
  }
  index = { parents, children, partners, siblings };
  treeIndexes.set(tree, index);
  return index;
}

function parentsOf(tree: TreeState, id: PersonId): PersonId[] {
  return indexOf(tree).parents.get(id) ?? [];
}

function partnersOf(tree: TreeState, id: PersonId): PersonId[] {
  return indexOf(tree).partners.get(id) ?? [];
}

function birthYear(p: Person | undefined): number {
  if (!p?.birthDate) return Number.POSITIVE_INFINITY;
  const m = p.birthDate.match(/-?\d{3,4}/);
  return m ? parseInt(m[0], 10) : Number.POSITIVE_INFINITY;
}

function nameKey(p: Person | undefined): string {
  if (!p) return '';
  return `${p.lastName ?? ''} ${p.firstName ?? ''}`.toLowerCase();
}

function siblingOrder(tree: TreeState, a: PersonId, b: PersonId): number {
  const pa = tree.persons[a];
  const pb = tree.persons[b];
  const ya = birthYear(pa);
  const yb = birthYear(pb);
  if (ya !== yb) return ya - yb;
  return nameKey(pa).localeCompare(nameKey(pb));
}

export interface GenerationResult {
  generations: Map<PersonId, number>;
  /** Partners that cannot share a row: one is the other's descendant through another line */
  crossGenerationMarriages: Array<[PersonId, PersonId]>;
}

/**
 * Generations:
 *   1) Partners form clusters that share one row; a marriage whose partners are
 *      linked by descent cannot, and is reported instead of merged.
 *   2) Longest path over the cluster graph — gen(child) ≥ gen(parent) + 1.
 *   3) Pull every parent cluster down to one row above its nearest child, so a
 *      shorter ancestry line does not float above the other side.
 */
export function computeGenerationLayers(tree: TreeState): GenerationResult {
  const ids = Object.keys(tree.persons);
  const leader = new Map<PersonId, PersonId>(ids.map((id) => [id, id]));
  const find = (id: PersonId): PersonId => {
    let root = id;
    while (leader.get(root) !== root) root = leader.get(root)!;
    leader.set(id, root);
    return root;
  };

  const links = tree.parentChild.filter((l) => tree.persons[l.parentId] && tree.persons[l.childId]);

  /** Is cluster `to` reachable from cluster `from` going down parent→child links? */
  const reaches = (from: PersonId, to: PersonId): boolean => {
    const down = new Map<PersonId, PersonId[]>();
    for (const l of links) {
      const a = find(l.parentId);
      const list = down.get(a) ?? [];
      list.push(find(l.childId));
      down.set(a, list);
    }
    const seen = new Set<PersonId>([from]);
    const stack = [from];
    while (stack.length) {
      const cur = stack.pop()!;
      if (cur === to) return true;
      for (const n of down.get(cur) ?? []) {
        if (!seen.has(n)) {
          seen.add(n);
          stack.push(n);
        }
      }
    }
    return false;
  };

  const crossGenerationMarriages: Array<[PersonId, PersonId]> = [];
  const seenPairs = new Set<string>();
  for (const ps of tree.partnerships) {
    if (!tree.persons[ps.aId] || !tree.persons[ps.bId] || ps.aId === ps.bId) continue;
    const key = [ps.aId, ps.bId].sort().join('|');
    if (seenPairs.has(key)) continue;
    seenPairs.add(key);
    const a = find(ps.aId);
    const b = find(ps.bId);
    if (a === b) continue;
    if (reaches(a, b) || reaches(b, a)) {
      crossGenerationMarriages.push([ps.aId, ps.bId]);
      continue;
    }
    leader.set(a, b);
  }

  const clusters = new Set(ids.map(find));
  const children = new Map<PersonId, Set<PersonId>>();
  const parentCount = new Map<PersonId, number>([...clusters].map((c) => [c, 0]));
  for (const l of links) {
    const p = find(l.parentId);
    const c = find(l.childId);
    if (p === c) continue;
    const set = children.get(p) ?? new Set<PersonId>();
    if (set.has(c)) continue;
    set.add(c);
    children.set(p, set);
    parentCount.set(c, (parentCount.get(c) ?? 0) + 1);
  }

  // Kahn's order; input loops are rejected upstream, leftovers keep row 0.
  const order: PersonId[] = [];
  const indeg = new Map(parentCount);
  const queue = [...clusters].filter((c) => indeg.get(c) === 0);
  while (queue.length) {
    const c = queue.shift()!;
    order.push(c);
    for (const n of children.get(c) ?? []) {
      indeg.set(n, indeg.get(n)! - 1);
      if (indeg.get(n) === 0) queue.push(n);
    }
  }

  const layer = new Map<PersonId, number>([...clusters].map((c) => [c, 0]));
  for (const c of order) {
    for (const n of children.get(c) ?? []) {
      layer.set(n, Math.max(layer.get(n)!, layer.get(c)! + 1));
    }
  }
  const siblingGroups = new Map<string, Set<PersonId>>();
  {
    const parentsOfCluster = new Map<PersonId, Set<PersonId>>();
    for (const l of links) {
      const set = parentsOfCluster.get(l.childId) ?? new Set<PersonId>();
      set.add(l.parentId);
      parentsOfCluster.set(l.childId, set);
    }
    for (const [child, parents] of parentsOfCluster) {
      const key = [...parents].sort().join('|');
      const group = siblingGroups.get(key) ?? new Set<PersonId>();
      group.add(find(child));
      siblingGroups.set(key, group);
    }
  }

  // Soft passes, both only ever move clusters down: parents settle one row above
  // their nearest child, and siblings share a row whenever their own children allow it.
  let changed = true;
  for (let pass = 0; changed && pass < clusters.size + 2; pass++) {
    changed = false;
    for (let i = order.length - 1; i >= 0; i--) {
      const c = order[i]!;
      const kids = children.get(c);
      if (!kids || kids.size === 0) continue;
      let nearest = Infinity;
      for (const n of kids) nearest = Math.min(nearest, layer.get(n)!);
      if (nearest - 1 > layer.get(c)!) {
        layer.set(c, nearest - 1);
        changed = true;
      }
    }
    for (const group of siblingGroups.values()) {
      let row = -Infinity;
      for (const c of group) row = Math.max(row, layer.get(c)!);
      for (const c of group) {
        if (layer.get(c)! >= row) continue;
        const fits = [...(children.get(c) ?? [])].every((n) => layer.get(n)! > row);
        if (fits) {
          layer.set(c, row);
          changed = true;
        }
      }
    }
  }

  const generations = new Map<PersonId, number>(ids.map((id) => [id, layer.get(find(id)) ?? 0]));
  return { generations, crossGenerationMarriages };
}

function buildUnits(tree: TreeState): {
  units: Map<string, FamilyUnit>;
  childUnit: Map<PersonId, string>;
  parentUnits: Map<PersonId, string[]>;
} {
  const units = new Map<string, FamilyUnit>();

  for (const ps of tree.partnerships) {
    if (!tree.persons[ps.aId] || !tree.persons[ps.bId]) continue;
    const parents = [ps.aId, ps.bId].sort();
    const id = unitKey(parents);
    if (!units.has(id)) units.set(id, { id, parents, children: [] });
  }

  const childParents = new Map<PersonId, PersonId[]>();
  for (const pc of tree.parentChild) {
    if (!tree.persons[pc.parentId] || !tree.persons[pc.childId]) continue;
    const list = childParents.get(pc.childId) ?? [];
    if (!list.includes(pc.parentId)) list.push(pc.parentId);
    childParents.set(pc.childId, list);
  }

  const childUnit = new Map<PersonId, string>();
  for (const [child, parents] of childParents) {
    const sorted = [...parents].sort();
    const id = unitKey(sorted);
    let unit = units.get(id);
    if (!unit) {
      unit = { id, parents: sorted, children: [] };
      units.set(id, unit);
    }
    if (!unit.children.includes(child)) unit.children.push(child);
    childUnit.set(child, id);
  }

  const parentUnits = new Map<PersonId, string[]>();
  for (const u of units.values()) {
    for (const p of u.parents) {
      const list = parentUnits.get(p) ?? [];
      list.push(u.id);
      parentUnits.set(p, list);
    }
  }

  return { units, childUnit, parentUnits };
}

function ancestorCount(tree: TreeState, personId: PersonId): number {
  const seen = new Set<PersonId>();
  const stack = [personId];
  let count = 0;
  while (stack.length) {
    const cur = stack.pop()!;
    if (seen.has(cur)) continue;
    seen.add(cur);
    count++;
    for (const p of parentsOf(tree, cur)) stack.push(p);
  }
  return count;
}

/** Home person: deepest generation with both parents, preferring the richest ancestral line. */
function findProband(tree: TreeState, generations: Map<PersonId, number>): PersonId {
  const ids = Object.keys(tree.persons);
  const withTwoParents = ids.filter((id) => parentsOf(tree, id).length >= 2);
  const pool = withTwoParents.length > 0 ? withTwoParents : ids;

  const scores = new Map<PersonId, number>();
  for (const id of pool) {
    let s = ancestorCount(tree, id) * 100;
    s += (generations.get(id) ?? 0) * 10;
    if (childrenOfPerson(tree, id).length === 0) s += 5;
    const by = birthYear(tree.persons[id]);
    if (Number.isFinite(by)) s += by / 100_000;
    scores.set(id, s);
  }

  const ranked = [...pool].sort(
    (a, b) =>
      scores.get(b)! - scores.get(a)! ||
      nameKey(tree.persons[a]).localeCompare(nameKey(tree.persons[b]))
  );
  return ranked[0] ?? ids[0]!;
}

type BranchSide = 'left' | 'center' | 'right' | 'shared';

export type { BranchSide };

function ancestorsWithDepth(tree: TreeState, id: PersonId): Map<PersonId, number> {
  const depth = new Map<PersonId, number>([[id, 0]]);
  const queue = [id];
  while (queue.length) {
    const cur = queue.shift()!;
    for (const p of orderedParents(tree, cur)) {
      if (depth.has(p)) continue;
      depth.set(p, depth.get(cur)! + 1);
      queue.push(p);
    }
  }
  return depth;
}

/**
 * Direct ancestors take the side of the proband parent they descend from; collateral
 * kin then take the side of their nearest direct ancestor, closest generations first.
 */
function assignBranchSides(tree: TreeState, proband: PersonId): Map<PersonId, BranchSide> {
  const side = new Map<PersonId, BranchSide>();

  const markMarriedIn = (id: PersonId, s: BranchSide) => {
    for (const p of partnersOf(tree, id)) {
      if (!side.has(p) && parentsOf(tree, p).length === 0) side.set(p, s);
    }
  };
  /** A person, their married-in spouses and all unmarked descendants */
  const markDown = (id: PersonId, s: BranchSide) => {
    const stack = [id];
    while (stack.length) {
      const cur = stack.pop()!;
      if (side.has(cur) && cur !== id) continue;
      if (!side.has(cur)) side.set(cur, s);
      markMarriedIn(cur, s);
      for (const c of childrenOfPerson(tree, cur)) if (!side.has(c)) stack.push(c);
    }
  };

  side.set(proband, 'center');
  for (const s of siblingsOf(tree, proband)) markDown(s, 'center');
  markDown(proband, 'center');

  const [father, mother] = orderedParents(tree, proband);
  const left = father ? ancestorsWithDepth(tree, father) : new Map<PersonId, number>();
  const right = mother ? ancestorsWithDepth(tree, mother) : new Map<PersonId, number>();
  const direct: Array<{ id: PersonId; depth: number; s: BranchSide }> = [];
  for (const [id, depth] of left) direct.push({ id, depth, s: right.has(id) ? 'shared' : 'left' });
  for (const [id, depth] of right) if (!left.has(id)) direct.push({ id, depth, s: 'right' });
  for (const d of direct) side.set(d.id, d.s);
  direct.sort((a, b) => a.depth - b.depth);

  for (const { id, s } of direct) {
    markMarriedIn(id, s);
    for (const sib of siblingsOf(tree, id)) if (!side.has(sib)) markDown(sib, s);
  }

  for (const id of Object.keys(tree.persons)) {
    if (!side.has(id)) side.set(id, 'center');
  }
  return side;
}

function siblingsOf(tree: TreeState, personId: PersonId): PersonId[] {
  return indexOf(tree).siblings.get(personId) ?? [];
}

function orderedParents(tree: TreeState, personId: PersonId): PersonId[] {
  return [...parentsOf(tree, personId)].sort((a, b) => {
    const ga = tree.persons[a]?.gender;
    const gb = tree.persons[b]?.gender;
    if (ga === 'male' && gb !== 'male') return -1;
    if (gb === 'male' && ga !== 'male') return 1;
    return siblingOrder(tree, a, b);
  });
}

function childrenOfPerson(tree: TreeState, personId: PersonId): PersonId[] {
  return indexOf(tree).children.get(personId) ?? [];
}

/** Direct ancestors of proband (proband → parents → grandparents → …). */
export function computeAncestralSpine(tree: TreeState, proband: PersonId): Set<PersonId> {
  const spine = new Set<PersonId>([proband]);
  let frontier: PersonId[] = [proband];
  while (frontier.length > 0) {
    const next: PersonId[] = [];
    for (const id of frontier) {
      for (const p of orderedParents(tree, id)) {
        if (!spine.has(p)) {
          spine.add(p);
          next.push(p);
        }
      }
    }
    frontier = next;
  }
  return spine;
}

/**
 * Proband-centered pedigree: direct ancestors on a vertical spine; collateral relatives
 * fan out to the sides at smaller size so parent→child links stay readable.
 */
export function computeFamilyLayout(
  tree: TreeState,
  options?: { anchorId?: PersonId }
): {
  positions: Map<PersonId, LayoutPosition>;
  families: FamilyGroupLayout[];
  generations: Map<PersonId, number>;
  spine: Set<PersonId>;
  proband: PersonId;
  branchSide: Map<PersonId, BranchSide>;
  diagnostics: LayoutDiagnostics;
} {
  const positions = new Map<PersonId, LayoutPosition>();
  const ids = Object.keys(tree.persons);
  if (ids.length === 0) {
    return {
      positions,
      families: [],
      generations: new Map(),
      spine: new Set(),
      proband: '',
      branchSide: new Map(),
      diagnostics: {
        sharedAncestry: new Set(),
        crossGenerationMarriages: [],
        intermarriedSiblings: [],
      },
    };
  }

  const { generations, crossGenerationMarriages } = computeGenerationLayers(tree);
  const { units } = buildUnits(tree);

  const minGen = Math.min(...generations.values());
  const genY = (g: number) => (g - minGen) * (NODE_H + GAP_Y);
  /** Siblings can sit on different rows when one married into a deeper line */
  const rowOf = (id: PersonId) => genY(generations.get(id) ?? 0);

  const proband = options?.anchorId ?? findProband(tree, generations);
  const spine = computeAncestralSpine(tree, proband);
  const branchSide = assignBranchSides(tree, proband);
  const sharedAncestry = new Set(
    [...branchSide].filter(([, s]) => s === 'shared').map(([id]) => id)
  );

  function onSpine(personId: PersonId): boolean {
    return spine.has(personId);
  }

  /** Placement side: shared kin is centered like the proband's own line */
  function sideOf(personId: PersonId): BranchSide {
    const s = branchSide.get(personId);
    return !s || s === 'shared' ? 'center' : s;
  }

  function nodeW(personId: PersonId): number {
    return onSpine(personId) ? NODE_W : COLLATERAL_NODE_W;
  }

  /** Married-in spouse placed adjacent to their partner. */
  function adjacentPartnerOf(personId: PersonId): PersonId | null {
    const row = generations.get(personId);
    const partners = partnersOf(tree, personId).filter((p) => generations.get(p) === row);
    if (partners.length === 0) return null;
    const meHas = parentsOf(tree, personId).length > 0;
    for (const p of partners) {
      const pHas = parentsOf(tree, p).length > 0;
      if (meHas && !pHas) return p;
      if (!meHas && !pHas && personId < p) return p;
    }
    return null;
  }

  function coupleWidth(personId: PersonId): number {
    const w = nodeW(personId);
    return adjacentPartnerOf(personId) ? w * 2 + PARTNER_GAP : w;
  }

  const rowOcc = new Map<number, Array<{ left: number; right: number }>>();
  const ROW_MIN_GAP = 36;
  const NODE_VISUAL_PAD = 10;

  function rowSegments(y: number): Array<{ left: number; right: number }> {
    return rowOcc.get(y) ?? [];
  }

  function overlapsRow(y: number, left: number, right: number, gap = ROW_MIN_GAP): boolean {
    for (const seg of rowSegments(y)) {
      if (left < seg.right + gap && right > seg.left - gap) return true;
    }
    return false;
  }

  function registerRow(y: number, left: number, right: number): void {
    const list = rowOcc.get(y) ?? [];
    list.push({ left: left - NODE_VISUAL_PAD, right: right + NODE_VISUAL_PAD });
    rowOcc.set(y, list);
  }

  /** Nudge centerX until the couple block fits on the row. */
  function resolveCenterX(
    y: number,
    centerX: number,
    coupleW: number,
    prefer: 'left' | 'right' = 'right'
  ): number {
    let left = centerX - coupleW / 2;
    let right = left + coupleW;
    if (!overlapsRow(y, left, right)) return centerX;

    let guard = 0;
    while (overlapsRow(y, left, right) && guard++ < 500) {
      const segs = rowSegments(y);
      if (prefer === 'right') {
        let maxRight = left;
        for (const seg of segs) {
          if (left < seg.right + ROW_MIN_GAP && right > seg.left - ROW_MIN_GAP) {
            maxRight = Math.max(maxRight, seg.right + ROW_MIN_GAP);
          }
        }
        left = maxRight;
      } else {
        let minLeft = left;
        for (const seg of segs) {
          if (left < seg.right + ROW_MIN_GAP && right > seg.left - ROW_MIN_GAP) {
            minLeft = Math.min(minLeft, seg.left - ROW_MIN_GAP - coupleW);
          }
        }
        left = minLeft;
      }
      right = left + coupleW;
      centerX = left + coupleW / 2;
    }
    return centerX;
  }

  function seedRowOccFromPositions(): void {
    rowOcc.clear();
    const seen = new Set<PersonId>();
    for (const id of ids) {
      if (seen.has(id)) continue;
      const pos = positions.get(id);
      if (!pos) continue;
      const partner = adjacentPartnerOf(id);
      const partnerPos = partner ? positions.get(partner) : null;
      if (partner && partnerPos && partnerPos.y === pos.y) {
        const left = Math.min(pos.x, partnerPos.x);
        const right = Math.max(pos.x + nodeW(id), partnerPos.x + nodeW(partner));
        registerRow(pos.y, left, right);
        seen.add(partner);
      } else {
        registerRow(pos.y, pos.x, pos.x + nodeW(id));
      }
      seen.add(id);
    }
  }

  const placed = new Set<PersonId>();

  function coupleBounds(centerX: number, coupleW: number): { left: number; right: number } {
    const left = centerX - coupleW / 2;
    return { left, right: left + coupleW };
  }

  function setPos(personId: PersonId, leftX: number, y: number): void {
    // Spine people are seated once, by their strip.
    if (onSpine(personId) && placed.has(personId)) return;
    positions.set(personId, { x: leftX, y });
    placed.add(personId);
  }

  function placeCouple(
    personId: PersonId,
    centerX: number,
    y: number,
    exact = false,
    prefer: 'left' | 'right' = 'right'
  ): void {
    if (placed.has(personId) && !exact) return;

    const coupleW = coupleWidth(personId);
    const resolved = exact ? centerX : resolveCenterX(y, centerX, coupleW, prefer);
    const { left: leftX, right } = coupleBounds(resolved, coupleW);
    const w = nodeW(personId);
    setPos(personId, leftX, y);
    const partner = adjacentPartnerOf(personId);
    if (partner) {
      setPos(partner, leftX + w + PARTNER_GAP, y);
    }
    registerRow(y, leftX, right);
  }

  function nodeCenterX(personId: PersonId): number {
    const pos = positions.get(personId);
    if (!pos) return 0;
    const partner = adjacentPartnerOf(personId);
    const partnerPos = partner ? positions.get(partner) : null;
    const w = nodeW(personId);
    if (partner && partnerPos && partnerPos.y === pos.y) {
      return (pos.x + partnerPos.x + nodeW(partner)) / 2;
    }
    return pos.x + w / 2;
  }

  /** One person's own center; nodeCenterX is the center of their couple block */
  function personCenterX(personId: PersonId): number {
    const pos = positions.get(personId);
    return pos ? pos.x + nodeW(personId) / 2 : 0;
  }

  function subtreeRightX(rootId: PersonId): number {
    let max = -Infinity;
    const visit = new Set<PersonId>([rootId]);
    const q = [rootId];
    while (q.length) {
      const id = q.shift()!;
      const pos = positions.get(id);
      if (pos) max = Math.max(max, pos.x + nodeW(id));
      for (const c of childrenOfPerson(tree, id)) {
        if (!visit.has(c)) {
          visit.add(c);
          q.push(c);
        }
      }
    }
    return max;
  }

  /** Horizontal space a collateral descendant column needs (self + nested children). */
  function subtreeLayoutWidth(personId: PersonId): number {
    const kids = childrenOfPerson(tree, personId);
    if (kids.length === 0) return coupleWidth(personId);
    let row = 0;
    for (const c of kids) {
      row += subtreeLayoutWidth(c) + COLLATERAL_SIB_GAP;
    }
    return Math.max(coupleWidth(personId), row - COLLATERAL_SIB_GAP);
  }

  function subtreeLeftX(rootId: PersonId): number {
    let min = Infinity;
    const visit = new Set<PersonId>([rootId]);
    const q = [rootId];
    while (q.length) {
      const id = q.shift()!;
      const pos = positions.get(id);
      if (pos) min = Math.min(min, pos.x);
      for (const c of childrenOfPerson(tree, id)) {
        if (!visit.has(c)) {
          visit.add(c);
          q.push(c);
        }
      }
    }
    return min;
  }

  function placeCollateralDescendants(personId: PersonId, centerX: number): void {
    const kids = childrenOfPerson(tree, personId);
    if (kids.length === 0) return;

    const parentCx = placed.has(personId) ? nodeCenterX(personId) : centerX;
    const unplaced = kids.filter((c) => !placed.has(c));
    if (unplaced.length === 0) return;

    let kidsW = 0;
    for (let i = 0; i < unplaced.length; i++) {
      kidsW += subtreeLayoutWidth(unplaced[i]!);
      if (i > 0) kidsW += COLLATERAL_SIB_GAP;
    }

    const side = sideOf(personId);
    const ordered = side === 'left' ? [...unplaced].reverse() : unplaced;
    let cursor =
      side === 'left'
        ? parentCx - coupleWidth(personId) / 2 - COLLATERAL_GAP
        : side === 'right'
          ? parentCx + coupleWidth(personId) / 2 + COLLATERAL_GAP
          : parentCx - kidsW / 2;

    for (const c of ordered) {
      const colW = subtreeLayoutWidth(c);
      const childY = genY(generations.get(c) ?? 0);
      if (side === 'left') {
        cursor -= colW;
        placeCouple(c, cursor + colW / 2, childY, false, 'left');
        placeCollateralDescendants(c, nodeCenterX(c));
        cursor = subtreeLeftX(c) - COLLATERAL_SIB_GAP;
      } else if (side === 'right') {
        placeCouple(c, cursor + colW / 2, childY, false, 'right');
        placeCollateralDescendants(c, nodeCenterX(c));
        cursor = subtreeRightX(c) + COLLATERAL_SIB_GAP;
      } else {
        const childCenter = cursor + colW / 2;
        placeCouple(c, childCenter, childY, true);
        placeCollateralDescendants(c, childCenter);
        cursor += colW + COLLATERAL_SIB_GAP;
      }
    }
  }

  type Dir = 'left' | 'right' | 'center';
  /** Which way a spine person's sibling fan and married-in spouses grow */
  const stripDir = new Map<PersonId, Dir>();
  /** Offset of a spine person's parent hub from their own center */
  const hubOffset = new Map<PersonId, number>();
  const stripParents = new Map<PersonId, PersonId[]>();
  const claimed = new Set<PersonId>();
  const HALF_W = NODE_W / 2;
  const PARTNER_PITCH = NODE_W + PARTNER_GAP;

  /** Per-row extents of an ancestry, relative to one x, plus where its spine centers lie */
  interface Contour {
    rows: Map<number, { l: number; r: number }>;
    spineMin: number;
    spineMax: number;
  }

  const emptyContour = (): Contour => ({
    rows: new Map(),
    spineMin: Infinity,
    spineMax: -Infinity,
  });

  function addSpan(c: Contour, y: number, l: number, r: number): void {
    const cur = c.rows.get(y);
    c.rows.set(y, cur ? { l: Math.min(cur.l, l), r: Math.max(cur.r, r) } : { l, r });
  }

  function addContour(into: Contour, from: Contour, dx: number): void {
    for (const [y, span] of from.rows) addSpan(into, y, span.l + dx, span.r + dx);
    into.spineMin = Math.min(into.spineMin, from.spineMin + dx);
    into.spineMax = Math.max(into.spineMax, from.spineMax + dx);
  }

  /** Smallest shift that keeps `right` a row gap clear of `left` on every shared row */
  function rowClearance(left: Contour, right: Contour): number {
    let need = -Infinity;
    for (const [y, a] of left.rows) {
      const b = right.rows.get(y);
      if (b) need = Math.max(need, a.r + ROW_MIN_GAP - b.l);
    }
    return need;
  }

  function maxRight(c: Contour): number {
    let m = -Infinity;
    for (const span of c.rows.values()) m = Math.max(m, span.r);
    return m;
  }

  function minLeft(c: Contour): number {
    let m = Infinity;
    for (const span of c.rows.values()) m = Math.min(m, span.l);
    return m;
  }

  /** Married-in spouses of a spine person, laid out beside them on the outward side */
  function extraSpouses(personId: PersonId): PersonId[] {
    const row = generations.get(personId);
    return partnersOf(tree, personId).filter(
      (p) => !onSpine(p) && generations.get(p) === row && parentsOf(tree, p).length === 0
    );
  }

  /** A spine person's own row: the node, married-in spouses and sibling fan */
  function ownRow(personId: PersonId, dir: Dir, dx: number, into: Contour): void {
    const fan = extraSpouses(personId).length * PARTNER_PITCH + collateralSiblingsWidth(personId);
    const l = -HALF_W - (dir === 'left' ? fan : 0);
    const r = HALF_W + (dir === 'left' ? 0 : fan);
    addSpan(into, rowOf(personId), l + dx, r + dx);
    into.spineMin = Math.min(into.spineMin, dx);
    into.spineMax = Math.max(into.spineMax, dx);
  }

  /**
   * Bottom-up pass of the ancestor tree (Reingold–Tilford style). Parents sit centered
   * above their child; where a father's and a mother's ancestries would collide, the
   * two ancestries are pushed apart while the couple itself stays together. Returns the
   * contour of the person's ancestry relative to their own center.
   */
  function measureAncestry(personId: PersonId, dir: Dir): Contour {
    stripDir.set(personId, dir);
    hubOffset.set(personId, 0);
    // Claim parents before recursing: a pedigree-collapse ancestor is laid out once.
    const ps = orderedParents(tree, personId).filter((p) => onSpine(p) && !claimed.has(p));
    for (const p of ps) claimed.add(p);
    stripParents.set(personId, ps);
    const out = emptyContour();

    if (ps.length >= 2) {
      const [f, m] = ps as [PersonId, PersonId];
      const af = measureAncestry(f, 'left');
      const am = measureAncestry(m, 'right');
      const half = PARTNER_PITCH / 2;
      // Fixed parts around the hub: the two parents' own rows.
      const rowF = emptyContour();
      ownRow(f, 'left', -half, rowF);
      const rowM = emptyContour();
      ownRow(m, 'right', half, rowM);
      const ancF = emptyContour();
      addContour(ancF, af, -half);
      const ancM = emptyContour();
      addContour(ancM, am, half);

      // Shift s moves the father's ancestry left by s/2 and the mother's right by s/2.
      let s = 0;
      s = Math.max(s, rowClearance(ancF, ancM));
      s = Math.max(s, 2 * rowClearance(ancF, rowM));
      s = Math.max(s, 2 * rowClearance(rowF, ancM));
      // Each partner's spine ancestors keep a strip of their own.
      if (af.rows.size > 0 && am.rows.size > 0)
        s = Math.max(s, ancF.spineMax - ancM.spineMin + NODE_W);
      if (dir === 'center') {
        // Proband's parents split the plane: each family stays on its own side of the hub.
        s = Math.max(
          s,
          2 * (maxRight(ancF) + ROW_MIN_GAP / 2),
          2 * (ROW_MIN_GAP / 2 - minLeft(ancM))
        );
        s = Math.max(s, 2 * (ancF.spineMax + half), 2 * (half - ancM.spineMin));
      }
      if (af.rows.size > 0) hubOffset.set(f, hubOffset.get(f)! - s / 2);
      if (am.rows.size > 0) hubOffset.set(m, hubOffset.get(m)! + s / 2);

      addContour(out, rowF, 0);
      addContour(out, rowM, 0);
      addContour(out, ancF, af.rows.size > 0 ? -s / 2 : 0);
      addContour(out, ancM, am.rows.size > 0 ? s / 2 : 0);
    } else if (ps.length === 1) {
      const p = ps[0]!;
      const pdir: Dir = dir === 'center' ? 'right' : dir;
      const ap = measureAncestry(p, pdir);
      ownRow(p, pdir, 0, out);
      addContour(out, ap, 0);
    }
    return out;
  }

  /** Top-down pass: seat a spine person at `centerX`, then their parents above */
  function placeStrip(personId: PersonId, centerX: number): void {
    const y = rowOf(personId);
    setPos(personId, centerX - HALF_W, y);
    const outward = stripDir.get(personId) === 'left' ? -1 : 1;
    let edge = centerX + outward * HALF_W;
    for (const sp of extraSpouses(personId)) {
      if (placed.has(sp)) continue;
      const x = outward < 0 ? edge - PARTNER_PITCH : edge + PARTNER_GAP;
      setPos(sp, x, y);
      edge += outward * PARTNER_PITCH;
    }
    const ps = stripParents.get(personId) ?? [];
    const hub = centerX + (hubOffset.get(personId) ?? 0);
    if (ps.length >= 2) {
      const [f, m] = ps as [PersonId, PersonId];
      frozenCoupleSlots.set(f < m ? `${f}|${m}` : `${m}|${f}`, { left: f, right: m });
      placeStrip(f, hub - PARTNER_PITCH / 2);
      placeStrip(m, hub + PARTNER_PITCH / 2);
    } else if (ps.length === 1) {
      placeStrip(ps[0]!, hub);
    }
  }

  /** Width the non-spine siblings of a spine anchor will occupy beside them. */
  function collateralSiblingsWidth(anchorId: PersonId): number {
    const sibs = siblingsOf(tree, anchorId).filter((s) => !onSpine(s));
    if (sibs.length === 0) return 0;
    let w = COLLATERAL_GAP;
    for (const s of sibs) w += coupleWidth(s) + COLLATERAL_SIB_GAP;
    return w;
  }

  /** Center X of a person's parent couple (used to nest sibling groups). */
  function parentsCenterX(personId: PersonId): number {
    const ps = orderedParents(tree, personId).filter((p) => positions.has(p));
    if (ps.length === 0) return nodeCenterX(personId);
    let sum = 0;
    for (const p of ps) sum += personCenterX(p);
    return sum / ps.length;
  }

  function spineParentCenterX(personId: PersonId): number | null {
    const ps = orderedParents(tree, personId).filter((p) => onSpine(p) && positions.has(p));
    if (ps.length === 0) return null;
    if (ps.length === 1) return nodeCenterX(ps[0]!);
    return (personCenterX(ps[0]!) + personCenterX(ps[1]!)) / 2;
  }

  /**
   * Left/right slots so each partner sits under their own parent's column.
   * Frozen on first computation: later passes move parents around, and
   * re-deriving the order from live coordinates would flip couples after
   * their siblings were already fanned out to the old sides.
   */
  const frozenCoupleSlots = new Map<string, { left: PersonId; right: PersonId }>();
  function coupleSlots(a: PersonId, b: PersonId): { left: PersonId; right: PersonId } {
    const key = a < b ? `${a}|${b}` : `${b}|${a}`;
    const frozen = frozenCoupleSlots.get(key);
    if (frozen) return frozen;

    const compute = (): { left: PersonId; right: PersonId } => {
      const aPc = spineParentCenterX(a);
      const bPc = spineParentCenterX(b);
      if (aPc !== null && bPc !== null && Math.abs(aPc - bPc) > 4) {
        return aPc <= bPc ? { left: a, right: b } : { left: b, right: a };
      }
      const ga = tree.persons[a]?.gender;
      const gb = tree.persons[b]?.gender;
      if (ga === 'male' && gb !== 'male') return { left: a, right: b };
      if (gb === 'male' && ga !== 'male') return { left: b, right: a };
      const fallbackA = aPc ?? parentsCenterX(a);
      const fallbackB = bPc ?? parentsCenterX(b);
      return fallbackA <= fallbackB ? { left: a, right: b } : { left: b, right: a };
    };

    const result = compute();
    frozenCoupleSlots.set(key, result);
    return result;
  }

  function spineParentCount(personId: PersonId): number {
    return orderedParents(tree, personId).filter((p) => onSpine(p) && positions.has(p)).length;
  }

  function placeSpineCoupleAt(leftP: PersonId, rightP: PersonId, cx: number, y: number): void {
    const leftX = cx - NODE_W - PARTNER_GAP / 2;
    const rightX = cx + PARTNER_GAP / 2;
    positions.set(leftP, { x: leftX, y });
    positions.set(rightP, { x: rightX, y });
    placed.add(leftP);
    placed.add(rightP);
    for (const pid of [leftP, rightP]) {
      const partner = adjacentPartnerOf(pid);
      if (!partner || partner === leftP || partner === rightP) continue;
      const baseX = pid === leftP ? leftX : rightX;
      positions.set(partner, { x: baseX + NODE_W + PARTNER_GAP, y });
      placed.add(partner);
    }
    registerRow(y, leftX, rightX + NODE_W);
  }

  /**
   * Siblings of each spine person fill the fan their strip reserved on its outward
   * side; their descendants grow away from the midline on their branch's side.
   */
  function layoutAllCollateral(): void {
    const anchors = [...spine]
      .filter((id) => positions.has(id))
      .sort((a, b) => rowOf(a) - rowOf(b) || personCenterX(a) - personCenterX(b));
    for (const anchorId of anchors) {
      const sibs = siblingsOf(tree, anchorId).filter((s) => !onSpine(s) && !placed.has(s));
      if (sibs.length === 0) continue;
      const out: 'left' | 'right' = stripDir.get(anchorId) === 'left' ? 'left' : 'right';
      const y = rowOf(anchorId);
      const block = [anchorId, ...extraSpouses(anchorId)].filter(
        (id) => positions.get(id)?.y === y
      );
      let cursor =
        out === 'left'
          ? Math.min(...block.map((id) => positions.get(id)!.x)) - COLLATERAL_GAP
          : Math.max(...block.map((id) => positions.get(id)!.x + nodeW(id))) + COLLATERAL_GAP;
      for (const s of out === 'left' ? [...sibs].reverse() : sibs) {
        const cw = coupleWidth(s);
        const cx = out === 'left' ? cursor - cw / 2 : cursor + cw / 2;
        // The strip reserved this slot, so take it as is; the overlap pass settles rare clashes.
        placeCouple(s, cx, rowOf(s), rowOf(s) === y, out);
        placeCollateralDescendants(s, nodeCenterX(s));
        cursor =
          out === 'left' ? cursor - cw - COLLATERAL_SIB_GAP : cursor + cw + COLLATERAL_SIB_GAP;
      }
    }
  }

  function placeMarriedCoupleAt(leftP: PersonId, rightP: PersonId, cx: number, y: number): void {
    if (onSpine(leftP) && onSpine(rightP)) {
      placeSpineCoupleAt(leftP, rightP, cx, y);
      return;
    }
    const wL = nodeW(leftP);
    const wR = nodeW(rightP);
    const totalW = wL + PARTNER_GAP + wR;
    const leftX = cx - totalW / 2;
    positions.set(leftP, { x: leftX, y });
    positions.set(rightP, { x: leftX + wL + PARTNER_GAP, y });
    placed.add(leftP);
    placed.add(rightP);
    registerRow(y, leftX, leftX + totalW);
  }

  /** Snap every marriage row back to the standard partner gap. */
  function ensureCouplesAdjacent(): void {
    const seen = new Set<string>();
    for (const ps of tree.partnerships) {
      const key = [ps.aId, ps.bId].sort().join('|');
      if (seen.has(key)) continue;
      seen.add(key);
      const a = ps.aId;
      const b = ps.bId;
      if (!positions.has(a) || !positions.has(b)) continue;
      const posA = positions.get(a)!;
      const posB = positions.get(b)!;
      if (posA.y !== posB.y) continue;

      // Spine people stay in their strips: a spouse from elsewhere comes to them.
      if (onSpine(a) !== onSpine(b)) {
        const anchor = onSpine(a) ? a : b;
        const other = anchor === a ? b : a;
        const anchorPos = positions.get(anchor)!;
        const otherPos = positions.get(other)!;
        if (otherPos.y !== anchorPos.y) continue;
        const step = stripDir.get(anchor) === 'left' ? -PARTNER_PITCH : PARTNER_PITCH;
        // The first free partner slot on the outward side; earlier spouses keep theirs.
        const taken = (x: number) =>
          ids.some(
            (id) =>
              id !== other &&
              positions.get(id)?.y === anchorPos.y &&
              Math.abs(positions.get(id)!.x - x) < NODE_W
          );
        let x = anchorPos.x + step;
        while (taken(x) && x !== otherPos.x) x += step;
        otherPos.x = x;
        continue;
      }
      if (onSpine(a) && onSpine(b) && !frozenCoupleSlots.has(a < b ? `${a}|${b}` : `${b}|${a}`))
        continue;

      const { left, right } = coupleSlots(a, b);
      const leftPos = positions.get(left)!;
      const rightPos = positions.get(right)!;
      const wL = nodeW(left);
      const wR = nodeW(right);
      const gap = rightPos.x - (leftPos.x + wL);
      if (Math.abs(gap - PARTNER_GAP) <= 2) continue;

      // Anchor at the partner rooted in the ancestral line: a spouse married in
      // from a stray family must come to the sibling group, not drag the
      // sibling toward the stray family across the whole tree.
      const total = wL + PARTNER_GAP + wR;
      const leftRooted = spineParentCount(left) > 0;
      const rightRooted = spineParentCount(right) > 0;
      let cx: number;
      if (leftRooted && !rightRooted) {
        cx = leftPos.x + total / 2;
      } else if (rightRooted && !leftRooted) {
        cx = rightPos.x + wR - total / 2;
      } else {
        cx = (leftPos.x + wL / 2 + rightPos.x + wR / 2) / 2;
      }
      placeMarriedCoupleAt(left, right, cx, leftPos.y);
    }
  }

  /** Final safety pass: couples move as one block; blocks get pushed apart outward from the midline so nodes never overlap. */
  function resolveRowOverlaps(): void {
    const midline = nodeCenterX(proband);
    const rows = new Map<number, PersonId[]>();
    for (const id of ids) {
      const pos = positions.get(id);
      if (!pos) continue;
      const list = rows.get(pos.y) ?? [];
      list.push(id);
      rows.set(pos.y, list);
    }

    for (const rowIds of rows.values()) {
      const onRow = new Set(rowIds);
      const leader = new Map<PersonId, PersonId>(rowIds.map((id) => [id, id]));
      const find = (id: PersonId): PersonId => {
        let root = id;
        while (leader.get(root) !== root) root = leader.get(root)!;
        return root;
      };
      for (const ps of tree.partnerships) {
        if (!onRow.has(ps.aId) || !onRow.has(ps.bId)) continue;
        // A spouse from outside the spine stays movable, or a clash beside it could never resolve.
        if (onSpine(ps.aId) !== onSpine(ps.bId)) continue;
        leader.set(find(ps.aId), find(ps.bId));
      }

      const groups = new Map<PersonId, PersonId[]>();
      for (const id of rowIds) {
        const root = find(id);
        const list = groups.get(root) ?? [];
        list.push(id);
        groups.set(root, list);
      }

      const blocks = [...groups.values()].map((members) => {
        // Re-pack marriage chains (e.g. one person with two spouses) tightly:
        // members keep their order but sit exactly PARTNER_GAP apart.
        if (members.length > 2 && !members.some((id) => onSpine(id))) {
          members.sort((a, b) => positions.get(a)!.x - positions.get(b)!.x);
          let total = -PARTNER_GAP;
          for (const id of members) total += nodeW(id) + PARTNER_GAP;
          const oldCenter =
            (Math.min(...members.map((id) => positions.get(id)!.x)) +
              Math.max(...members.map((id) => positions.get(id)!.x + nodeW(id)))) /
            2;
          let cursor = oldCenter - total / 2;
          for (const id of members) {
            positions.get(id)!.x = cursor;
            cursor += nodeW(id) + PARTNER_GAP;
          }
        }
        let left = Infinity;
        let right = -Infinity;
        for (const id of members) {
          const pos = positions.get(id)!;
          left = Math.min(left, pos.x);
          right = Math.max(right, pos.x + nodeW(id));
        }
        return { members, left, right };
      });
      // Spine blocks are already seated in their strips; everything else moves away from them.
      const isSpine = (b: { members: PersonId[] }) => b.members.some((id) => onSpine(id));
      blocks.sort(
        (a, b) =>
          Number(isSpine(b)) - Number(isSpine(a)) ||
          Math.abs((a.left + a.right) / 2 - midline) - Math.abs((b.left + b.right) / 2 - midline)
      );

      const fixed: Array<{ left: number; right: number }> = [];
      const collidesWith = (left: number, right: number) =>
        fixed.find((seg) => left < seg.right + ROW_MIN_GAP && right > seg.left - ROW_MIN_GAP);

      for (const block of blocks) {
        let left = block.left;
        let right = block.right;
        const sides = new Set(block.members.map((id) => sideOf(id)));
        const dir = sides.has('left')
          ? -1
          : sides.has('right')
            ? 1
            : (left + right) / 2 < midline
              ? -1
              : 1;
        let guard = 0;
        let hit = isSpine(block) ? undefined : collidesWith(left, right);
        while (hit && guard++ < 128) {
          const dx = dir < 0 ? hit.left - ROW_MIN_GAP - right : hit.right + ROW_MIN_GAP - left;
          left += dx;
          right += dx;
          hit = collidesWith(left, right);
        }
        const dx = left - block.left;
        if (Math.abs(dx) > 0.01) {
          for (const id of block.members) {
            positions.get(id)!.x += dx;
          }
        }
        fixed.push({ left, right });
      }
    }
  }

  function intermarriedSiblings(): Array<[PersonId, PersonId]> {
    const out: Array<[PersonId, PersonId]> = [];
    for (const { left, right } of frozenCoupleSlots.values()) {
      const leftKin = new Set(siblingsOf(tree, left));
      const rightKin = new Set(siblingsOf(tree, right));
      for (const ps of tree.partnerships) {
        if (leftKin.has(ps.aId) && rightKin.has(ps.bId)) out.push([ps.aId, ps.bId]);
        else if (leftKin.has(ps.bId) && rightKin.has(ps.aId)) out.push([ps.bId, ps.aId]);
      }
    }
    return out;
  }

  claimed.add(proband);
  measureAncestry(proband, 'center');
  placeStrip(proband, 0);
  seedRowOccFromPositions();
  layoutAllCollateral();

  const isDescendantOfProband = (id: PersonId): boolean => {
    if (id === proband) return false;
    const stack = [...childrenOfPerson(tree, proband)];
    const seen = new Set(stack);
    while (stack.length) {
      const cur = stack.pop()!;
      if (cur === id) return true;
      for (const c of childrenOfPerson(tree, cur)) {
        if (!seen.has(c)) {
          seen.add(c);
          stack.push(c);
        }
      }
    }
    return false;
  };

  let strayCursor = 0;
  for (const id of ids) {
    const pos = positions.get(id);
    if (pos) strayCursor = Math.max(strayCursor, pos.x + nodeW(id));
  }
  strayCursor += FAMILY_GAP;
  for (const id of ids) {
    if (placed.has(id)) continue;
    if (isDescendantOfProband(id)) continue;
    const cw = coupleWidth(id);
    placeCouple(id, strayCursor + cw / 2, genY(generations.get(id) ?? 0));
    placeCollateralDescendants(id, nodeCenterX(id));
    strayCursor += cw + FAMILY_GAP;
  }

  seedRowOccFromPositions();
  ensureCouplesAdjacent();
  resolveRowOverlaps();

  if (positions.has(proband) && childrenOfPerson(tree, proband).length > 0) {
    placeCollateralDescendants(proband, nodeCenterX(proband));
    seedRowOccFromPositions();
    ensureCouplesAdjacent();
  }

  const families: FamilyGroupLayout[] = [];
  for (const u of units.values()) {
    if (u.parents.length === 0) continue;
    const ps = u.parents.map((p) => positions.get(p)).filter(Boolean) as LayoutPosition[];
    if (ps.length === 0) continue;

    const spineChild = u.children.find((c) => onSpine(c));
    const onSpineFam = u.children.some((c) => onSpine(c)) && u.parents.some((p) => onSpine(p));

    const minPy = Math.min(...ps.map((p) => p.y));

    // Hub sits on the marriage bar — centered between parents, not at children centroid.
    let hubX: number;
    if (u.parents.length === 2) {
      hubX = (personCenterX(u.parents[0]!) + personCenterX(u.parents[1]!)) / 2;
    } else if (u.parents.length === 1) {
      hubX = nodeCenterX(u.parents[0]!);
    } else if (spineChild) {
      hubX = nodeCenterX(spineChild);
    } else if (u.children.length > 0) {
      let sum = 0;
      let n = 0;
      for (const c of u.children) {
        const cp = positions.get(c);
        if (!cp) continue;
        sum += cp.x + nodeW(c) / 2;
        n++;
      }
      hubX = n > 0 ? sum / n : 0;
    } else {
      hubX = nodeCenterX(u.parents[0]!);
    }

    const parentAnchorBottom = Math.max(
      ...u.parents.map((p) => (onSpine(p) ? NODE_ANCHOR_BOTTOM : COLLATERAL_ANCHOR_BOTTOM))
    );
    const g = Math.min(...u.parents.map((p) => generations.get(p) ?? 0));
    families.push({
      id: u.id,
      parents: u.parents,
      children: u.children,
      generation: g,
      x: hubX,
      y: minPy + parentAnchorBottom + MARRIAGE_BAR_DROP,
      onSpine: onSpineFam,
    });
  }

  const probandCenter = nodeCenterX(proband);
  let minY = Infinity;
  for (const p of positions.values()) {
    p.x -= probandCenter;
    if (p.y < minY) minY = p.y;
  }
  if (!isFinite(minY)) minY = 0;
  for (const p of positions.values()) {
    p.y -= minY;
  }
  for (const f of families) {
    f.x -= probandCenter;
    f.y -= minY;
  }

  return {
    positions,
    families,
    generations,
    spine,
    proband,
    branchSide,
    diagnostics: {
      sharedAncestry,
      crossGenerationMarriages,
      intermarriedSiblings: intermarriedSiblings(),
    },
  };
}
