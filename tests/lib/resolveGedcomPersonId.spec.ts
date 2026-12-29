import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { resolveGedcomPersonId } from '@/lib/resolveGedcomPersonId';
import { parseGedcom } from '@/services/gedcom';

describe('resolveGedcomPersonId', () => {
  it('maps GEDCOM xref to internal person id', () => {
    const tree = parseGedcom(readFileSync(join(process.cwd(), 'tests/fixtures/basic.ged'), 'utf8'));
    const id = resolveGedcomPersonId(tree, '@I2@');
    expect(id).toBeDefined();
    expect(tree.persons[id!]?.gedcomXref).toBe('I2');
  });
});
