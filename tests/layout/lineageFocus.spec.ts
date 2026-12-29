import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  collectDescendantFanViolations,
  collectLayoutViolations,
  formatDescendantFanViolation,
  formatLayoutViolation,
} from '@/lib/layoutAssertions';
import { computeFamilyLayout } from '@/lib/layoutTree';
import { computeLineage, filterTreeToIds, personDisplayName } from '@/lib/treeOps';
import { parseGedcom } from '@/services/gedcom';
import type { PersonId, TreeState } from '@/types';

function assertLayoutClean(tree: TreeState, anchorId: PersonId, label: string) {
  const layout = computeFamilyLayout(tree, { anchorId });
  const layoutHits = collectLayoutViolations(tree, layout).map((v) =>
    formatLayoutViolation(v, tree)
  );
  const fanHits = collectDescendantFanViolations(tree, layout).map((v) =>
    formatDescendantFanViolation(v, tree)
  );
  expect([...layoutHits, ...fanHits], label).toEqual([]);
}

describe('lineage focus layout', () => {
  const dimaCandidates = [
    join(process.cwd(), 'ged', 'dima_main.ged'),
    join(process.cwd(), '../../ancestra/ged/dima_main.ged'),
  ];

  it('layout invariants on Антін Роздорожнюк lineage when dima_main.ged is present', () => {
    const dimaMain = dimaCandidates.find((p) => {
      try {
        readFileSync(p);
        return true;
      } catch {
        return false;
      }
    });
    if (!dimaMain) return;

    const full = parseGedcom(readFileSync(dimaMain, 'utf8'));
    let focusId: PersonId | null = null;
    for (const [id, p] of Object.entries(full.persons)) {
      const name = personDisplayName(p);
      if (name === 'Антін Роздорожнюк') focusId = id;
    }
    expect(focusId, 'Антін Роздорожнюк in dima_main.ged').not.toBeNull();

    const filtered = filterTreeToIds(full, computeLineage(full, focusId!));
    assertLayoutClean(filtered, focusId!, 'Антін Роздорожнюк lineage');
  });
});
