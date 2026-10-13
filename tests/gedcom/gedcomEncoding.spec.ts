import { describe, expect, it } from 'vitest';
import { addParentChildOp, addPartnershipOp, addPersonOp } from '@/lib/treeOps';
import { computeTreeStats } from '@/lib/treeStats';
import { exportGedcom, parseGedcom } from '@/services/gedcom';
import { emptyTree, type TreeState } from '@/types';

const utf8 = (s: string) => Array.from(new TextEncoder().encode(s));
const file = (...parts: Array<string | number[]>) =>
  new Uint8Array(parts.flatMap((p) => (typeof p === 'string' ? utf8(p) : p)));

const people = (tree: TreeState) => Object.values(tree.persons);
const byName = (tree: TreeState, first: string) => people(tree).find((p) => p.firstName === first)!;

describe('GEDCOM input', () => {
  it('reads files with CR-only line breaks', () => {
    const tree = parseGedcom('0 HEAD\r0 @I1@ INDI\r1 NAME Ann /Lee/\r1 SEX F\r0 TRLR\r');
    expect(people(tree).map((p) => [p.firstName, p.lastName, p.gender])).toEqual([
      ['Ann', 'Lee', 'female'],
    ]);
  });

  it('decodes a windows-1251 file by its CHAR header', () => {
    // "Іван /Петренко/" in windows-1251
    const ivan = [0xb2, 0xe2, 0xe0, 0xed];
    const petrenko = [0xcf, 0xe5, 0xf2, 0xf0, 0xe5, 0xed, 0xea, 0xee];
    const bytes = file(
      '0 HEAD\r\n1 CHAR WINDOWS-1251\r\n0 @I1@ INDI\r\n1 NAME ',
      ivan,
      ' /',
      petrenko,
      '/\r\n0 TRLR\r\n'
    );
    const [p] = people(parseGedcom(bytes));
    expect([p!.firstName, p!.lastName]).toEqual(['Іван', 'Петренко']);
  });

  it('decodes ANSEL with combining marks before the letter', () => {
    // "Mu<diaeresis>ller" and "<L-stroke>o<acute>dz"
    const bytes = file(
      '0 HEAD\n1 CHAR ANSEL\n0 @I1@ INDI\n1 NAME Hans /M',
      [0xe8],
      'uller/\n1 BIRT\n2 PLAC ',
      [0xa1],
      [0xe2],
      'odz\n0 TRLR\n'
    );
    const tree = parseGedcom(bytes);
    expect(byName(tree, 'Hans').lastName).toBe('Müller');
    expect(tree.events[0]!.place).toBe('Łódz');
  });

  it('joins a UTF-8 character split across CONC lines', () => {
    // "Київ" with the two bytes of "ї" split between lines
    const bytes = file(
      '0 HEAD\n1 CHAR UTF-8\n0 @I1@ INDI\n1 NAME Ann /Lee/\n1 NOTE Born in Ки',
      [0xd1],
      '\n2 CONC ',
      [0x97],
      'в, Ukraine\n0 TRLR\n'
    );
    expect(people(parseGedcom(bytes))[0]!.notes).toBe('Born in Київ, Ukraine');
  });

  it('reads inline and linked notes with CONT and CONC', () => {
    const tree = parseGedcom(
      [
        '0 @I1@ INDI',
        '1 NAME Ann /Lee/',
        '1 NOTE First line',
        '2 CONT second li',
        '2 CONC ne',
        '1 NOTE @N1@',
        '0 @N1@ NOTE Shared',
        '1 CONT note',
      ].join('\n')
    );
    expect(people(tree)[0]!.notes).toBe('First line\nsecond line\n\nShared\nnote');
  });

  it('continues a long place with CONC', () => {
    const tree = parseGedcom(
      ['0 @I1@ INDI', '1 NAME Ann /Lee/', '1 BIRT', '2 PLAC Saint Peters', '3 CONC burg'].join('\n')
    );
    expect(tree.events[0]!.place).toBe('Saint Petersburg');
  });

  it('links a child to every family listed in FAMC', () => {
    const tree = parseGedcom(
      [
        '0 @I1@ INDI',
        '1 NAME Bio /Mum/',
        '0 @I2@ INDI',
        '1 NAME Step /Mum/',
        '0 @I3@ INDI',
        '1 NAME Kid /Lee/',
        '1 FAMC @F1@',
        '1 FAMC @F2@',
        '0 @F1@ FAM',
        '1 WIFE @I1@',
        '0 @F2@ FAM',
        '1 WIFE @I2@',
      ].join('\n')
    );
    const kid = byName(tree, 'Kid').id;
    expect(tree.parentChild.filter((l) => l.childId === kid)).toHaveLength(2);
  });

  it('keeps a name suffix apart from the surname', () => {
    const tree = parseGedcom(
      ['0 @I1@ INDI', '1 NAME John /Doe/ Jr', '1 NAME Johnny /Doe/'].join('\n')
    );
    const p = people(tree)[0]!;
    expect([p.firstName, p.lastName, p.nameSuffix]).toEqual(['John', 'Doe', 'Jr']);
  });

  it('does not write an import marker into notes', () => {
    expect(people(parseGedcom('0 @I1@ INDI\n1 NAME Ann /Lee/'))[0]!.notes).toBeUndefined();
  });

  it('counts a death without a date as deceased', () => {
    const tree = parseGedcom(
      ['0 @I1@ INDI', '1 NAME Ann /Lee/', '1 DEAT Y', '0 @I2@ INDI', '1 NAME Bob /Lee/'].join('\n')
    );
    expect(computeTreeStats(tree)).toEqual({ total: 2, living: 1, deceased: 1 });
  });
});

describe('GEDCOM output', () => {
  it('round-trips long multi-line notes and suffixes', () => {
    const tree = emptyTree();
    const notes = `${'word '.repeat(120).trim()}\nSecond paragraph\n\nAfter a blank line`;
    addPersonOp(tree, { firstName: 'John', lastName: 'Doe', nameSuffix: 'III', notes });
    const text = exportGedcom(tree);
    expect(text.split('\n').every((l) => l.length < 255)).toBe(true);
    const p = people(parseGedcom(text))[0]!;
    expect(p.notes).toBe(notes);
    expect(p.nameSuffix).toBe('III');
  });

  it('writes empty names without inventing a surname', () => {
    const tree = emptyTree();
    addPersonOp(tree, { firstName: 'Ann', lastName: '' });
    addPersonOp(tree, { firstName: '', lastName: '' });
    const text = exportGedcom(tree);
    expect(text).toContain('1 NAME Ann //');
    expect(text).toContain('1 NAME //');
    expect(text).not.toContain('Unknown');
  });

  it('gives HUSB and WIFE by gender and writes FAMS/FAMC back links', () => {
    const tree = emptyTree();
    const wife = addPersonOp(tree, { firstName: 'Ann', lastName: 'Lee', gender: 'female' });
    const husband = addPersonOp(tree, { firstName: 'Bob', lastName: 'Lee', gender: 'male' });
    const kid = addPersonOp(tree, { firstName: 'Cid', lastName: 'Lee' });
    addPartnershipOp(tree, wife, husband);
    addParentChildOp(tree, wife, kid);
    addParentChildOp(tree, husband, kid);
    const lines = exportGedcom(tree).split('\n');
    expect(lines).toContain('1 HUSB @I2@');
    expect(lines).toContain('1 WIFE @I1@');
    const indi = (xref: string) =>
      lines
        .slice(lines.indexOf(`0 ${xref} INDI`) + 1)
        .join('\n')
        .split('\n0 ')[0];
    expect(indi('@I1@')).toContain('1 FAMS @F4@');
    expect(indi('@I3@')).toContain('1 FAMC @F4@');
    expect(lines).toContain('2 VERS 5.5.1');
    expect(lines).toContain('0 @SUBM1@ SUBM');
  });

  it('keeps a child of A and B in their family when A has another partner', () => {
    const tree = emptyTree();
    const a = addPersonOp(tree, { firstName: 'A', lastName: 'X', gender: 'male' });
    const b = addPersonOp(tree, { firstName: 'B', lastName: 'X', gender: 'female' });
    const c = addPersonOp(tree, { firstName: 'C', lastName: 'X', gender: 'female' });
    const kid = addPersonOp(tree, { firstName: 'Kid', lastName: 'X' });
    addPartnershipOp(tree, a, c);
    addPartnershipOp(tree, a, b);
    addParentChildOp(tree, a, kid);
    addParentChildOp(tree, b, kid);
    const re = parseGedcom(exportGedcom(tree));
    const parents = re.parentChild
      .filter((l) => l.childId === byName(re, 'Kid').id)
      .map((l) => re.persons[l.parentId]!.firstName)
      .sort();
    expect(parents).toEqual(['A', 'B']);
  });
});
