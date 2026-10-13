import { describe, expect, it } from 'vitest';
import { normalizeTree } from '@/lib/treeValidation';
import { parseTreeJson } from '@/services/jsonExport';
import { computeLineage } from '@/lib/treeOps';

const person = (id: string) => ({ id, firstName: id, lastName: 'Lee' });

describe('normalizeTree', () => {
  it('rejects data without a persons object', () => {
    expect(() => normalizeTree({ persons: null })).toThrow();
    expect(() => normalizeTree([])).toThrow();
    expect(() => parseTreeJson('{"persons": 3}')).toThrow();
  });

  it('drops dangling, duplicate and self links', () => {
    const { tree, removed } = normalizeTree({
      persons: { a: person('a'), b: person('b') },
      parentChild: [
        { id: '1', parentId: 'a', childId: 'b' },
        { id: '2', parentId: 'a', childId: 'b' },
        { id: '3', parentId: 'a', childId: 'zz' },
        'junk',
      ],
      partnerships: [
        { id: '4', aId: 'a', bId: 'a' },
        { id: '5', aId: 'a', bId: 'nobody' },
      ],
      events: [
        { id: 'e1', type: 'BIRT', personIds: ['a', 'zz'] },
        { id: 'e2', type: 'DEAT', personIds: ['zz'] },
      ],
    });
    expect(tree.parentChild.map((l) => l.id)).toEqual(['1']);
    expect(tree.partnerships).toHaveLength(0);
    expect(tree.events).toEqual([{ id: 'e1', type: 'BIRT', personIds: ['a'] }]);
    expect(removed).toBe(6);
  });

  it('breaks parent-child loops', () => {
    const { tree } = normalizeTree({
      persons: { a: person('a'), b: person('b'), c: person('c') },
      parentChild: [
        { id: '1', parentId: 'a', childId: 'b' },
        { id: '2', parentId: 'b', childId: 'c' },
        { id: '3', parentId: 'c', childId: 'a' },
      ],
    });
    expect(tree.parentChild.map((l) => l.id)).toEqual(['1', '2']);
  });

  it('fixes person ids and fills missing names', () => {
    const { tree } = normalizeTree({ persons: { a: { id: 'other', firstName: 5 }, b: 'nope' } });
    expect(tree.persons).toEqual({ a: { id: 'a', firstName: '', lastName: '' } });
  });

  it('only keeps inline image photos', () => {
    const png = 'data:image/png;base64,iVBORw0KGgo=';
    const { tree } = normalizeTree({
      persons: {
        a: { ...person('a'), photoDataUrl: png },
        b: { ...person('b'), photoDataUrl: 'https://tracker.example/p.png' },
        c: { ...person('c'), photoDataUrl: 'data:image/svg+xml;base64,PHN2Zz4=' },
      },
    });
    expect(tree.persons.a!.photoDataUrl).toBe(png);
    expect(tree.persons.b!.photoDataUrl).toBeUndefined();
    expect(tree.persons.c!.photoDataUrl).toBeUndefined();
  });
});

describe('computeLineage', () => {
  it('collects ancestors and descendants but not siblings', () => {
    const { tree } = normalizeTree({
      persons: {
        gp: person('gp'),
        p: person('p'),
        sib: person('sib'),
        me: person('me'),
        kid: person('kid'),
      },
      parentChild: [
        { id: '1', parentId: 'gp', childId: 'p' },
        { id: '2', parentId: 'p', childId: 'me' },
        { id: '3', parentId: 'p', childId: 'sib' },
        { id: '4', parentId: 'me', childId: 'kid' },
      ],
    });
    expect([...computeLineage(tree, 'me')].sort()).toEqual(['gp', 'kid', 'me', 'p']);
  });
});
