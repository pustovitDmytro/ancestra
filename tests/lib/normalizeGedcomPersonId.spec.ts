import { describe, expect, it } from 'vitest';
import { normalizeGedcomPersonId } from '@/lib/normalizeGedcomPersonId';

describe('normalizeGedcomPersonId', () => {
  it('strips GEDCOM xref delimiters', () => {
    expect(normalizeGedcomPersonId('@I30@')).toBe('I30');
    expect(normalizeGedcomPersonId('I30')).toBe('I30');
    expect(normalizeGedcomPersonId('  @I1@ ')).toBe('I1');
  });
});
