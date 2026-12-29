import { normalizeTree, type NormalizeResult } from '@/lib/treeValidation';
import type { TreeState } from '@/types';

export function exportTreeJson(tree: TreeState): string {
  return JSON.stringify(tree, null, 2);
}

export function parseTreeJson(text: string): NormalizeResult {
  return normalizeTree(JSON.parse(text));
}
