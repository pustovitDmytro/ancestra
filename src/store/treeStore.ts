import { create } from 'zustand';
import { emptyTree, type Person, type PersonId, type TreeState } from '@/types';
import {
  addParentChildOp,
  addPartnershipOp,
  addPersonOp,
  cloneTree,
  removeParentChildOp,
  removePartnershipOp,
  removePersonOp,
  isTreeEmpty,
  syncPersonDateEventsOp,
} from '@/lib/treeOps';

const HISTORY_MAX = 50;
/** Edits with the same coalesce key closer than this merge into one undo step */
const COALESCE_MS = 1500;

export type AppView = 'tree' | 'people' | 'events';

/** `readonly`: another tab holds the tree; `disabled`: the saved tree could not be loaded */
export type PersistenceState = 'ok' | 'error' | 'readonly' | 'disabled';

type PersonPatch = Partial<Omit<Person, 'id'>>;

interface TreeStore {
  tree: TreeState;
  view: AppView;
  selectedId: PersonId | null;
  focusedId: PersonId | null;
  searchQuery: string;
  hydrated: boolean;
  past: TreeState[];
  future: TreeState[];
  lastCommit: { key: string; at: number } | null;
  persistence: PersistenceState;
  persistenceMessage: string | null;

  setPersistence: (state: PersistenceState, message?: string | null) => void;
  setHydrated: (v: boolean) => void;
  setView: (v: AppView) => void;
  setSearchQuery: (q: string) => void;
  selectPerson: (id: PersonId | null) => void;
  focusLineage: (id: PersonId) => void;
  clearFocus: () => void;

  commit: (next: TreeState, coalesceKey?: string) => void;
  undo: () => void;
  redo: () => void;

  addPerson: (partial: Partial<Omit<Person, 'id'>> & Pick<Person, 'firstName' | 'lastName'>) => PersonId;
  updatePerson: (id: PersonId, patch: PersonPatch, opts?: { coalesce?: string }) => void;
  deletePerson: (id: PersonId) => void;
  addParentChild: (parentId: PersonId, childId: PersonId) => void;
  removeParentChild: (linkId: string) => void;
  addPartnership: (aId: PersonId, bId: PersonId) => void;
  removePartnership: (linkId: string) => void;
  clearAll: () => void;
  /** Replace the tree as an undoable step */
  importTree: (next: TreeState) => void;
  /** Load the stored tree at startup, without history */
  hydrateTree: (next: TreeState) => void;
}

export const useTreeStore = create<TreeStore>((set, get) => ({
    tree: emptyTree(),
    view: 'tree',
    selectedId: null,
    focusedId: null,
    searchQuery: '',
    hydrated: false,
    past: [],
    future: [],
    lastCommit: null,
    persistence: 'ok',
    persistenceMessage: null,

    setPersistence: (state, message = null) =>
      set({ persistence: state, persistenceMessage: message }),
    setHydrated: (v) => set({ hydrated: v }),
    setView: (v) => set({ view: v }),
    setSearchQuery: (q) => set({ searchQuery: q }),
    selectPerson: (id) => set({ selectedId: id }),
    focusLineage: (id) => set({ focusedId: id, selectedId: id }),
    clearFocus: () => set({ focusedId: null }),

    // Every action copies the tree before mutating it, so history keeps plain references.
    commit: (next, coalesceKey) => {
      const { tree, past, lastCommit } = get();
      const now = Date.now();
      const merge =
        !!coalesceKey &&
        lastCommit?.key === coalesceKey &&
        now - lastCommit.at < COALESCE_MS &&
        past.length > 0;
      const pastNext = merge ? past : [...past, tree].slice(-HISTORY_MAX);
      set({
        tree: next,
        past: pastNext,
        future: [],
        lastCommit: coalesceKey ? { key: coalesceKey, at: now } : null,
      });
    },

    undo: () => {
      const { past, tree, future } = get();
      if (past.length === 0) return;
      set({
        tree: past[past.length - 1],
        past: past.slice(0, -1),
        future: [tree, ...future].slice(0, HISTORY_MAX),
        lastCommit: null,
      });
    },

    redo: () => {
      const { future, tree, past } = get();
      if (future.length === 0) return;
      const [next, ...rest] = future;
      set({
        tree: next,
        future: rest,
        past: [...past, tree].slice(-HISTORY_MAX),
        lastCommit: null,
      });
    },

    addPerson: (partial) => {
      const next = cloneTree(get().tree);
      const id = addPersonOp(next, partial);
      get().commit(next);
      return id;
    },

    updatePerson: (id, patch, opts) => {
      const current = get().tree.persons[id];
      if (!current) return;
      const changed = (Object.keys(patch) as (keyof PersonPatch)[]).some(
        (k) => current[k] !== patch[k]
      );
      if (!changed) return;
      const next = cloneTree(get().tree);
      Object.assign(next.persons[id], patch);
      if ('birthDate' in patch || 'deathDate' in patch) syncPersonDateEventsOp(next, id);
      get().commit(next, opts?.coalesce);
    },

    deletePerson: (id) => {
      const next = cloneTree(get().tree);
      if (!removePersonOp(next, id)) return;
      get().commit(next);
      const { selectedId: sel, focusedId: foc } = get();
      const patch: { selectedId?: null; focusedId?: null } = {};
      if (sel === id) patch.selectedId = null;
      if (foc === id) patch.focusedId = null;
      if (Object.keys(patch).length) set(patch);
    },

    addParentChild: (parentId, childId) => {
      const next = cloneTree(get().tree);
      if (addParentChildOp(next, parentId, childId)) get().commit(next);
    },

    removeParentChild: (linkId) => {
      const next = cloneTree(get().tree);
      if (removeParentChildOp(next, linkId)) get().commit(next);
    },

    addPartnership: (aId, bId) => {
      const next = cloneTree(get().tree);
      if (addPartnershipOp(next, aId, bId)) get().commit(next);
    },

    removePartnership: (linkId) => {
      const next = cloneTree(get().tree);
      if (removePartnershipOp(next, linkId)) get().commit(next);
    },

    clearAll: () => {
      if (isTreeEmpty(get().tree)) return;
      get().commit(emptyTree());
      set({ selectedId: null, focusedId: null });
    },

    importTree: (next) => {
      const tree = cloneTree(next);
      if (!tree.events) tree.events = [];
      get().commit(tree);
      set({ selectedId: null, focusedId: null });
    },

    hydrateTree: (next) => {
      set({
        tree: next,
        past: [],
        future: [],
        lastCommit: null,
        selectedId: null,
        focusedId: null,
      });
    },
  })
);

export function useCanUndo(): boolean {
  return useTreeStore((s) => s.past.length > 0);
}

export function useCanRedo(): boolean {
  return useTreeStore((s) => s.future.length > 0);
}
