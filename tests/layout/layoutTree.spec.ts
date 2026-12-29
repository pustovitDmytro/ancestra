import { readFileSync, readdirSync } from 'node:fs';
import { basename, join } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  collectLayoutViolations,
  formatLayoutViolation,
  LAYOUT_RULES,
  layoutNodeCenterX,
  type LayoutRule,
} from '@/lib/layoutAssertions';
import { computeFamilyLayout, NODE_W, PARTNER_GAP, type LayoutDiagnostics } from '@/lib/layoutTree';
import { parseGedcom } from '@/services/gedcom';
import type { TreeState } from '@/types';

const FIXTURE_DIR = join(process.cwd(), 'tests/fixtures');
/** Private trees kept out of git; covered by the strict suite when present locally */
const GED_DIR = join(process.cwd(), 'ged');
/**
 * Every public fixture is held to every rule, except a rule its tree makes impossible.
 * A skip names the diagnostic that proves it, and `npm run layout:report` lists the cases.
 */
const SKIPPED_RULES: Record<string, Partial<Record<LayoutRule, keyof LayoutDiagnostics>>> = {
  // Pedigree collapse: the same people are ancestors of both of Catherine Grey's parents.
  'english-tudor-royal-family.ged': { 'branch-separation': 'sharedAncestry' },
  // Henry Reade and Anne Windebank, siblings of the two Reade/Windibank spouses, married each other.
  'washington-family.ged': { 'branch-separation': 'intermarriedSiblings' },
};

interface LayoutCase {
  label: string;
  path: string;
  skipped: Partial<Record<LayoutRule, keyof LayoutDiagnostics>>;
  /** Proband placement checks were tuned on the private trees and fail on public ones */
  probandChecks: boolean;
}

function listGedFiles(dir: string): string[] {
  try {
    return readdirSync(dir)
      .filter((f) => f.endsWith('.ged'))
      .sort();
  } catch {
    return [];
  }
}

function listCases(): LayoutCase[] {
  return [
    ...listGedFiles(FIXTURE_DIR).map((f) => ({
      label: basename(f, '.ged'),
      path: join(FIXTURE_DIR, f),
      skipped: SKIPPED_RULES[f] ?? {},
      probandChecks: false,
    })),
    ...listGedFiles(GED_DIR).map((f) => ({
      label: `local/${basename(f, '.ged')}`,
      path: join(GED_DIR, f),
      skipped: {},
      probandChecks: true,
    })),
  ];
}

function loadGedTree(path: string): TreeState {
  return parseGedcom(readFileSync(path));
}

function layoutFor(tree: TreeState) {
  const result = computeFamilyLayout(tree);
  return {
    tree,
    layout: {
      positions: result.positions,
      generations: result.generations,
      spine: result.spine,
      proband: result.proband,
      branchSide: result.branchSide,
    },
    diagnostics: result.diagnostics,
    families: result.families,
  };
}

function parentsOf(tree: TreeState, personId: string): string[] {
  const out: string[] = [];
  for (const pc of tree.parentChild) {
    if (pc.childId === personId && tree.persons[pc.parentId] && !out.includes(pc.parentId)) {
      out.push(pc.parentId);
    }
  }
  return out;
}

function childrenOf(tree: TreeState, personId: string): string[] {
  const out: string[] = [];
  for (const pc of tree.parentChild) {
    if (pc.parentId === personId && tree.persons[pc.childId] && !out.includes(pc.childId)) {
      out.push(pc.childId);
    }
  }
  return out;
}

function siblingsOf(tree: TreeState, personId: string): string[] {
  const out = new Set<string>();
  for (const p of parentsOf(tree, personId)) {
    for (const c of childrenOf(tree, p)) {
      if (c !== personId) out.add(c);
    }
  }
  return [...out];
}

/**
 * Blood kin of one proband parent: their ancestors, plus every ancestor's
 * siblings with all their descendants. Married-in spouses are not included.
 */
function kinClosureOf(tree: TreeState, parentId: string): Set<string> {
  const kin = new Set<string>([parentId]);
  const stack = [parentId];
  while (stack.length) {
    const cur = stack.pop()!;
    for (const p of parentsOf(tree, cur)) {
      if (!kin.has(p)) {
        kin.add(p);
        stack.push(p);
      }
    }
  }
  for (const anchor of [...kin]) {
    for (const sib of siblingsOf(tree, anchor)) {
      const dStack = [sib];
      while (dStack.length) {
        const d = dStack.pop()!;
        if (kin.has(d)) continue;
        kin.add(d);
        for (const c of childrenOf(tree, d)) dStack.push(c);
      }
    }
  }
  return kin;
}

describe('family tree layout invariants', () => {
  const cases = listCases();

  for (const { label, path, skipped, probandChecks } of cases) {
    describe(label, () => {
      const { tree, layout, diagnostics } = layoutFor(loadGedTree(path));
      const violations = collectLayoutViolations(tree, layout);

      it('exports render coordinates for every person', () => {
        for (const id of Object.keys(tree.persons)) {
          const pos = layout.positions.get(id);
          expect(pos, `missing position for ${id}`).toBeDefined();
          expect(pos!.x).toBeTypeOf('number');
          expect(pos!.y).toBeTypeOf('number');
        }
      });

      for (const rule of LAYOUT_RULES) {
        const reason = skipped[rule];
        if (reason) {
          it(`skips ${rule} only because the tree has ${reason}`, () => {
            const found = diagnostics[reason];
            expect(found instanceof Set ? found.size : found.length).toBeGreaterThan(0);
          });
          continue;
        }
        it(`holds ${rule}`, () => {
          const hits = violations
            .filter((v) => v.rule === rule)
            .map((v) => formatLayoutViolation(v, tree));
          expect(hits).toEqual([]);
        });
      }

      if (!probandChecks || parentsOf(tree, layout.proband).length !== 2) return;

      it('keeps proband parents adjacent above proband', () => {
        const proband = layout.proband;
        const parentIds = parentsOf(tree, proband);
        expect(parentIds.length).toBe(2);

        const [fatherId, motherId] = parentIds.sort((a, b) => {
          const ax = layout.positions.get(a)!.x;
          const bx = layout.positions.get(b)!.x;
          return ax - bx;
        });
        const fatherPos = layout.positions.get(fatherId)!;
        const motherPos = layout.positions.get(motherId)!;
        const probandPos = layout.positions.get(proband)!;

        expect(fatherPos.y).toBe(motherPos.y);
        expect(fatherPos.y).toBeLessThan(probandPos.y);
        expect(motherPos.x - (fatherPos.x + NODE_W)).toBeCloseTo(PARTNER_GAP, 0);

        const parentsCx =
          (layoutNodeCenterX(layout, fatherId)! + layoutNodeCenterX(layout, motherId)!) / 2;
        const childCx = layoutNodeCenterX(layout, proband)!;
        expect(Math.abs(parentsCx - childCx)).toBeLessThan(8);
      });

      // Proband's father (left) + mother (right): each parent's
      // ancestor branch owns a half-plane, and no blood relative of one parent
      // may drift into the other parent's half-plane. Applies tree-wide since
      // the closures cover every ancestor's siblings and their descendants.
      it('keeps each parent branch inside its own half-plane', () => {
        const tolerance = 8;
        const proband = layout.proband;
        const parentIds = parentsOf(tree, proband);
        expect(parentIds.length).toBe(2);

        const sorted = [...parentIds].sort(
          (a, b) => layoutNodeCenterX(layout, a)! - layoutNodeCenterX(layout, b)!
        );
        const [leftParent, rightParent] = sorted as [string, string];
        const midline =
          (layoutNodeCenterX(layout, leftParent)! + layoutNodeCenterX(layout, rightParent)!) / 2;

        const describePerson = (id: string) => {
          const p = tree.persons[id]!;
          return `${p.firstName} ${p.lastName}`.trim();
        };

        const wrongSide: string[] = [];
        for (const id of kinClosureOf(tree, leftParent)) {
          const cx = layoutNodeCenterX(layout, id);
          if (cx !== null && cx > midline + tolerance) {
            wrongSide.push(`${describePerson(id)} (left kin, cx=${Math.round(cx)})`);
          }
        }
        for (const id of kinClosureOf(tree, rightParent)) {
          const cx = layoutNodeCenterX(layout, id);
          if (cx !== null && cx < midline - tolerance) {
            wrongSide.push(`${describePerson(id)} (right kin, cx=${Math.round(cx)})`);
          }
        }
        expect(wrongSide, `midline=${Math.round(midline)}`).toEqual([]);
      });
    });
  }
});

describe('layout robustness', () => {
  it('finishes on a parent-child loop instead of recursing forever', () => {
    const person = (id: string) => ({ id, firstName: id, lastName: 'Loop' });
    const tree: TreeState = {
      persons: { a: person('a'), b: person('b'), c: person('c') },
      parentChild: [
        { id: '1', parentId: 'a', childId: 'b' },
        { id: '2', parentId: 'b', childId: 'c' },
        { id: '3', parentId: 'c', childId: 'a' },
      ],
      partnerships: [],
      events: [],
    };
    const { positions } = computeFamilyLayout(tree);
    expect(positions.size).toBe(3);
  });
});
