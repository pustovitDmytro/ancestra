import { describe, expect, it } from 'vitest';
import { parseTreeTheme, treeThemeTokens } from '@/lib/treeTheme';

describe('treeTheme', () => {
  it('defaults unknown theme to dark', () => {
    expect(parseTreeTheme(undefined)).toBe('dark');
    expect(parseTreeTheme('')).toBe('dark');
  });

  it('parses light', () => {
    expect(parseTreeTheme('light')).toBe('light');
  });

  it('uses contrasting ink on each canvas background', () => {
    for (const theme of ['light', 'dark'] as const) {
      const t = treeThemeTokens(theme);
      expect(t.ink.toLowerCase()).not.toBe(t.canvasBg.toLowerCase());
    }
  });
});
