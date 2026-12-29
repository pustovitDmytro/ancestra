import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { captureDimensionsForTree } from '@/lib/captureDimensions';
import { computeLineage, filterTreeToIds } from '@/lib/treeOps';
import { parseGedcom } from '@/services/gedcom';

const fixture = join(process.cwd(), 'tests/fixtures/basic.ged');

describe('captureDimensionsForTree', () => {
  it('lineage subtree is no larger than full tree canvas', () => {
    const tree = parseGedcom(readFileSync(fixture, 'utf8'));
    const full = captureDimensionsForTree(tree);
    let compared = false;
    for (const personId of Object.keys(tree.persons)) {
      const lineage = filterTreeToIds(tree, computeLineage(tree, personId));
      if (Object.keys(lineage.persons).length >= Object.keys(tree.persons).length) continue;
      const sub = captureDimensionsForTree(lineage, { anchorId: personId });
      expect(sub.width * sub.height).toBeLessThanOrEqual(full.width * full.height);
      compared = true;
      break;
    }
    expect(compared).toBe(true);
  });
});
