import { beforeEach, describe, expect, it, vi } from 'vitest';
import { useTreeStore } from '@/store/treeStore';
import { emptyTree } from '@/types';

const store = () => useTreeStore.getState();

beforeEach(() => {
  store().hydrateTree(emptyTree());
  vi.useRealTimers();
});

function family() {
  const a = store().addPerson({ firstName: 'Ann', lastName: 'Lee' });
  const b = store().addPerson({ firstName: 'Bob', lastName: 'Lee' });
  const c = store().addPerson({ firstName: 'Cid', lastName: 'Lee' });
  store().addParentChild(a, b);
  store().addParentChild(b, c);
  return { a, b, c };
}

describe('tree store', () => {
  it('rejects a parent link that would close a loop', () => {
    const { a, c } = family();
    const before = store().past.length;
    store().addParentChild(c, a);
    store().addParentChild(a, a);
    expect(store().tree.parentChild).toHaveLength(2);
    expect(store().past).toHaveLength(before);
  });

  it('keeps no-op edits out of history', () => {
    const { a } = family();
    const before = store().past.length;
    store().updatePerson(a, { firstName: 'Ann' });
    store().addParentChild(a, Object.keys(store().tree.persons)[1]!);
    store().removePartnership('missing');
    store().deletePerson('missing');
    expect(store().past).toHaveLength(before);
  });

  it('undoes and redoes an edit', () => {
    const { a } = family();
    store().updatePerson(a, { firstName: 'Anna' });
    store().undo();
    expect(store().tree.persons[a]!.firstName).toBe('Ann');
    store().redo();
    expect(store().tree.persons[a]!.firstName).toBe('Anna');
  });

  it('merges quick edits with the same coalesce key into one undo step', () => {
    vi.useFakeTimers();
    const { a } = family();
    const before = store().past.length;
    store().updatePerson(a, { firstName: 'A' }, { coalesce: 'edit:a' });
    vi.advanceTimersByTime(500);
    store().updatePerson(a, { firstName: 'An' }, { coalesce: 'edit:a' });
    expect(store().past).toHaveLength(before + 1);
    store().undo();
    expect(store().tree.persons[a]!.firstName).toBe('Ann');
    vi.advanceTimersByTime(2000);
    store().updatePerson(a, { firstName: 'B' }, { coalesce: 'edit:a' });
    store().updatePerson(a, { firstName: 'C' }, { coalesce: 'edit:other' });
    expect(store().past).toHaveLength(before + 2);
  });

  it('makes an import undoable', () => {
    const { a } = family();
    const imported = emptyTree();
    imported.persons.x = { id: 'x', firstName: 'X', lastName: 'Y' };
    store().importTree(imported);
    expect(Object.keys(store().tree.persons)).toEqual(['x']);
    store().undo();
    expect(store().tree.persons[a]).toBeDefined();
  });

  it('starts with an empty history after hydration', () => {
    family();
    store().hydrateTree(emptyTree());
    expect(store().past).toHaveLength(0);
    expect(store().future).toHaveLength(0);
  });

  it('removes a person together with links and events', () => {
    const { b } = family();
    const c = Object.keys(store().tree.persons)[2]!;
    store().addPartnership(b, c);
    store().deletePerson(b);
    const { tree } = store();
    expect(tree.persons[b]).toBeUndefined();
    expect(tree.parentChild).toHaveLength(0);
    expect(tree.partnerships).toHaveLength(0);
    expect(tree.events.some((e) => e.personIds.includes(b))).toBe(false);
  });
});
