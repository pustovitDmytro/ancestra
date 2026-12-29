/**
 * Export a GEDCOM tree (full or one person's lineage) to PNG via the visual harness.
 * Usage: npm run tree:export -- path/to/tree.ged [-o out.png] [--lineage --person I30] [--scale 2]
 */
import { spawn, type ChildProcess } from 'node:child_process';
import { createServer } from 'node:net';
import { basename, dirname, resolve } from 'node:path';
import { existsSync, mkdirSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';
import { normalizeGedcomPersonId } from '@/lib/normalizeGedcomPersonId';
import { resolveGedcomPersonId } from '@/lib/resolveGedcomPersonId';
import { parseGedcom } from '@/services/gedcom';
import type { TreeTheme } from '@/lib/treeTheme';

const REPO_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');

type Args = {
  gedPath: string;
  output: string;
  lineage: boolean;
  person: string;
  scale: number;
  transparent: boolean;
  theme: TreeTheme;
};

function usage(): never {
  console.error(`Usage: npm run tree:export -- <file.ged> [-o out.png] [--lineage --person <id>] [--scale <n>]

  --ged <path>     GEDCOM file (alternative to positional path)
  -o, --output     PNG output path (default: <basename>.png or <basename>-<id>-lineage.png)
  --lineage        Export ancestors and descendants of --person only
  --person <id>    GEDCOM individual id (I30 or @I30@); required with --lineage
  --scale <n>      Device scale factor (default: 2)
  --theme light|dark   Graph palette (default: dark). Works with transparent and --opaque backgrounds.
  --opaque         Solid canvas fill in the chosen theme (default: transparent PNG)`);
  process.exit(1);
}

function parseArgs(argv: string[]): Args {
  let gedPath = '';
  let output = '';
  let lineage = false;
  let person = '';
  let scale = 2;
  let opaque = false;
  let theme: TreeTheme = 'dark';

  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--') continue;
    if (a === '--opaque') {
      opaque = true;
      continue;
    }
    if (a === '--lineage') {
      lineage = true;
      continue;
    }
    if (a === '--ged' && argv[i + 1]) {
      gedPath = argv[++i]!;
      continue;
    }
    if ((a === '-o' || a === '--output') && argv[i + 1]) {
      output = argv[++i]!;
      continue;
    }
    if (a === '--person' && argv[i + 1]) {
      person = argv[++i]!;
      continue;
    }
    if (a === '--scale' && argv[i + 1]) {
      scale = Number(argv[++i]);
      continue;
    }
    if (a === '--theme' && argv[i + 1]) {
      const t = argv[++i]!;
      if (t !== 'light' && t !== 'dark') {
        console.error('--theme must be light or dark');
        process.exit(1);
      }
      theme = t;
      continue;
    }
    if (a.startsWith('-')) usage();
    if (!gedPath) gedPath = a;
    else usage();
  }

  if (!gedPath) usage();
  if (lineage && !person) {
    console.error('--lineage requires --person <id>');
    process.exit(1);
  }
  if (!Number.isFinite(scale) || scale <= 0) {
    console.error('--scale must be a positive number');
    process.exit(1);
  }

  const resolvedGed = resolve(gedPath);
  if (!existsSync(resolvedGed)) {
    console.error(`GEDCOM not found: ${resolvedGed}`);
    process.exit(1);
  }

  if (!output) {
    const base = basename(resolvedGed, '.ged');
    output = lineage ? `${base}-${normalizeGedcomPersonId(person)}-lineage.png` : `${base}.png`;
  }

  return {
    gedPath: resolvedGed,
    output: resolve(output),
    lineage,
    person,
    scale,
    transparent: !opaque,
    theme,
  };
}

function getFreePort(): Promise<number> {
  return new Promise((resolvePort, reject) => {
    const server = createServer();
    server.listen(0, '127.0.0.1', () => {
      const addr = server.address();
      if (!addr || typeof addr === 'string') {
        reject(new Error('Could not bind ephemeral port'));
        return;
      }
      const port = addr.port;
      server.close((err) => (err ? reject(err) : resolvePort(port)));
    });
    server.on('error', reject);
  });
}

async function waitForServer(url: string, timeoutMs: number): Promise<void> {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    try {
      const res = await fetch(url);
      if (res.ok) return;
    } catch {
      /* retry */
    }
    await new Promise((r) => setTimeout(r, 150));
  }
  throw new Error(`Timed out waiting for ${url}`);
}

function startVite(
  port: number,
  gedPath: string,
  mode: string,
  person: string,
  transparent: boolean,
  theme: TreeTheme
): ChildProcess {
  return spawn(
    process.platform === 'win32' ? 'npx.cmd' : 'npx',
    [
      'vite',
      '--config',
      'vite.visual.config.ts',
      '--port',
      String(port),
      '--strictPort',
      '--host',
      '127.0.0.1',
    ],
    {
      cwd: REPO_ROOT,
      env: {
        ...process.env,
        ANCESTRA_EXPORT_GED_PATH: gedPath,
        ANCESTRA_EXPORT_MODE: mode,
        ANCESTRA_EXPORT_PERSON: person,
        ANCESTRA_EXPORT_TRANSPARENT: transparent ? '1' : '0',
        ANCESTRA_EXPORT_THEME: theme,
      },
      stdio: ['ignore', 'pipe', 'pipe'],
    }
  );
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  const tree = parseGedcom(readFileSync(args.gedPath, 'utf8'));

  if (args.lineage) {
    const personId = resolveGedcomPersonId(tree, args.person);
    if (!personId) {
      console.error(`Person not found in tree: ${args.person}`);
      process.exit(3);
    }
  }

  mkdirSync(dirname(args.output), { recursive: true });

  const port = await getFreePort();
  const baseUrl = `http://127.0.0.1:${port}`;
  const harnessUrl = new URL('/tests/visual/harness.html', baseUrl);
  harnessUrl.searchParams.set('ged', '__export__.ged');
  if (args.lineage) {
    harnessUrl.searchParams.set('mode', 'lineage');
    harnessUrl.searchParams.set('person', args.person);
  }
  if (args.transparent) {
    harnessUrl.searchParams.set('transparent', '1');
  }
  harnessUrl.searchParams.set('theme', args.theme);

  const vite = startVite(
    port,
    args.gedPath,
    args.lineage ? 'lineage' : 'full',
    args.lineage ? args.person : '',
    args.transparent,
    args.theme
  );

  let viteLog = '';
  vite.stderr?.on('data', (chunk: Buffer) => {
    viteLog += chunk.toString();
  });

  const killVite = () => {
    if (!vite.killed) vite.kill('SIGTERM');
  };

  try {
    await waitForServer(`${baseUrl}/tests/visual/harness.html`, 45_000);

    const browser = await chromium.launch();
    const context = await browser.newContext({
      deviceScaleFactor: args.scale,
      viewport: { width: 1280, height: 720 },
    });
    const page = await context.newPage();
    await page.goto(harnessUrl.toString());

    const error = await page
      .waitForFunction(
        () =>
          document.documentElement.dataset.treeRendered === 'true' ||
          document.documentElement.dataset.treeError != null,
        undefined,
        { timeout: 45_000 }
      )
      .then(() => page.evaluate(() => document.documentElement.dataset.treeError ?? null))
      .catch(() => 'render-timeout');

    if (error) {
      const body = await page
        .locator('#root')
        .innerText()
        .catch(() => '');
      console.error(
        error === 'render-timeout' ? 'Tree render timed out' : `Export failed: ${error}`,
        body ? `\n${body}` : ''
      );
      await browser.close();
      killVite();
      process.exit(error === 'render-timeout' ? 2 : 3);
    }

    await page.locator('.family-tree-canvas').screenshot({
      path: args.output,
      scale: 'device',
      animations: 'disabled',
      omitBackground: args.transparent,
    });

    await browser.close();
    console.log(args.output);
  } finally {
    killVite();
    await new Promise((r) => vite.on('exit', () => r(undefined)));
    if (viteLog.trim()) {
      console.error(viteLog.trim());
    }
  }
}

void main().catch((err) => {
  console.error(err);
  process.exit(1);
});
