import { execSync } from 'node:child_process';
import { fileURLToPath, URL } from 'node:url';
import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';

const src = fileURLToPath(new URL('./src', import.meta.url));

function gitShortHead(): string {
  try {
    return execSync('git rev-parse --short=7 HEAD', { encoding: 'utf8' }).trim();
  } catch {
    return '';
  }
}

function gitDirty(): boolean {
  try {
    execSync('git diff --quiet HEAD --', { stdio: 'ignore' });
    execSync('git diff --quiet --cached HEAD --', { stdio: 'ignore' });
    return false;
  } catch {
    return true;
  }
}

function resolveCommit(): string {
  const fromEnv = process.env.VITE_BUILD_COMMIT?.trim();
  if (fromEnv) return fromEnv.slice(0, 7);
  let sha = gitShortHead();
  if (sha && gitDirty()) sha += '+dirty';
  return sha;
}

function isoUtcSeconds(date = new Date()): string {
  return date.toISOString().replace(/\.\d{3}Z$/, 'Z');
}

export default defineConfig(({ command }) => {
  const commit = resolveCommit();
  if (commit && !process.env.VITE_BUILD_COMMIT) {
    process.env.VITE_BUILD_COMMIT = commit;
  }
  if (command === 'build' && !process.env.VITE_BUILD_DATE) {
    process.env.VITE_BUILD_DATE = isoUtcSeconds();
  }

  return {
    base: './',
    plugins: [react()],
    resolve: {
      alias: { '@': src },
    },
    test: {
      include: ['tests/**/*.spec.ts'],
      exclude: ['tests/visual/**', 'tests/e2e/**', 'node_modules/**'],
    },
  };
});
