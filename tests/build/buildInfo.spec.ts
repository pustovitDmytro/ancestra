import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  buildRows,
  formatBuildRowValue,
  formatCopyText,
  formatLabel,
  makeBuildInfo,
} from '@/lib/buildInfo';

async function loadBuildInfo() {
  vi.resetModules();
  return import('@/lib/buildInfo');
}

describe('buildInfo', () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it('formats prod CI label and rows', () => {
    const info = makeBuildInfo({
      buildNumber: 'ci-812',
      commit: '7aeb15f0123456',
      date: '2026-10-15T12:34:56Z',
      stand: '',
    });
    expect(formatLabel(info)).toBe('#ci-812 · 7aeb15f');
    expect(formatBuildRowValue(info)).toBe('ci-812');
    expect(buildRows(info).map((r) => r.value)).toEqual([
      'ci-812',
      '7aeb15f',
      '2026-10-15T12:34:56Z',
    ]);
  });

  it('formats qa preview label and rows', () => {
    const info = makeBuildInfo({
      buildNumber: 'ci-57',
      commit: 'abc1234deadbeef',
      date: '2026-12-29T10:00:00Z',
      stand: 'ancestra-4-build-version-label',
    });
    expect(formatLabel(info)).toBe('#ci-57 qa · abc1234');
    expect(formatBuildRowValue(info)).toBe('ci-57 qa');
  });

  it('formats local dev without date', () => {
    const info = makeBuildInfo({
      buildNumber: '',
      commit: '5e9e607',
      date: '2026-12-29T10:00:00Z',
      stand: '',
    });
    expect(formatLabel(info)).toBe('dev · 5e9e607');
    expect(buildRows(info).map((r) => r.title)).toEqual(['Збірка', 'Коміт']);
    expect(formatCopyText(info)).toContain('Збірка\tdev');
  });

  it('reads injected env on the preview stand', async () => {
    vi.stubEnv('VITE_STAND', 'ancestra-4-build-version-label');
    vi.stubEnv('VITE_BUILD_NUMBER', 'ci-99');
    vi.stubEnv('VITE_BUILD_COMMIT', 'fedcba9876543210');
    vi.stubEnv('VITE_BUILD_DATE', '2026-10-15T12:34:56Z');
    const { buildLabel, buildInfo } = await loadBuildInfo();
    expect(buildLabel).toBe('#ci-99 qa · fedcba9');
    expect(buildInfo.env).toBe('qa');
    expect(buildInfo.build).toBe('ci-99');
  });
});
