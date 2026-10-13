/**
 * Layout report for GEDCOM files: every invariant violation per rule, plus the
 * places where the tree makes a rule impossible (shared ancestry, cross-generation
 * marriages). Usage: npm run layout:report -- [file.ged ...]
 */
import { readFileSync, readdirSync } from 'node:fs';
import { join, relative } from 'node:path';
import {
  collectLayoutViolations,
  formatLayoutViolation,
  LAYOUT_RULES,
} from '@/lib/layoutAssertions';
import { computeFamilyLayout } from '@/lib/layoutTree';
import { personDisplayName } from '@/lib/treeOps';
import { parseGedcom } from '@/services/gedcom';

function gedFiles(dir: string): string[] {
  try {
    return readdirSync(dir)
      .filter((f) => f.endsWith('.ged'))
      .sort()
      .map((f) => join(dir, f));
  } catch {
    return [];
  }
}

const args = process.argv.slice(2).filter((a) => a !== '--');
const files = args.length > 0 ? args : [...gedFiles('tests/fixtures'), ...gedFiles('ged')];

for (const file of files) {
  const tree = parseGedcom(readFileSync(file));
  const started = performance.now();
  const layout = computeFamilyLayout(tree);
  const ms = performance.now() - started;
  const name = (id: string) => (tree.persons[id] ? personDisplayName(tree.persons[id]!) : id);
  const violations = collectLayoutViolations(tree, layout);

  console.log(`\n=== ${relative(process.cwd(), file)}`);
  console.log(
    `people ${Object.keys(tree.persons).length} · layout ${ms.toFixed(0)} ms · proband ${name(layout.proband)}`
  );
  for (const rule of LAYOUT_RULES) {
    const hits = violations.filter((v) => v.rule === rule);
    console.log(`\n[${rule}] ${hits.length}`);
    for (const v of hits) console.log(`  ${formatLayoutViolation(v, tree)}`);
  }

  const { sharedAncestry, crossGenerationMarriages, intermarriedSiblings } = layout.diagnostics;
  console.log(`\n[shared ancestry] ${sharedAncestry.size} — kin of both proband parents`);
  for (const id of sharedAncestry) console.log(`  ${name(id)}`);
  console.log(
    `\n[cross-generation marriages] ${crossGenerationMarriages.length} — partners kept on different rows`
  );
  for (const [a, b] of crossGenerationMarriages) {
    console.log(
      `  ${name(a)} (gen ${layout.generations.get(a)}) + ${name(b)} (gen ${layout.generations.get(b)})`
    );
  }
  console.log(
    `\n[intermarried siblings] ${intermarriedSiblings.length} — siblings of both partners of a spine couple married to each other`
  );
  for (const [a, b] of intermarriedSiblings) console.log(`  ${name(a)} + ${name(b)}`);
}
