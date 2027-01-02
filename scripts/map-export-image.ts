/**
 * Export per-person map layers to transparent PNGs (one file per country / oblast / raion).
 *
 * Usage:
 *   npm run map:export -- tree.ged --people I5,I17 -o ./map-exports
 */
import { spawn, type ChildProcess } from 'node:child_process';
import { createServer } from 'node:net';
import { basename, dirname, join, relative, resolve } from 'node:path';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';
import type { MapExportManifest } from '@/lib/places/mapExportFilename';
import { normalizeGedcomPersonId } from '@/lib/normalizeGedcomPersonId';
import { resolveGedcomPersonId } from '@/lib/resolveGedcomPersonId';
import { personDisplayName } from '@/lib/treeOps';
import { parseGedcom } from '@/services/gedcom';

const REPO_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');

type Args = {
  gedPath: string;
  outputDir: string;
  people: string[];
  scale: number;
  transparent: boolean;
  theme: 'light' | 'dark';
};

function usage(): never {
  console.error(`Usage: npm run map:export -- <file.ged> [options]

  --ged <path>         GEDCOM (or positional path)
  --person <id>        GEDCOM INDI id (repeatable)
  --people <i1,i2>     Comma-separated ids
  -o, --output         Output directory (default: ./map-exports)
  --scale <n>          Device scale factor (default: 2)
  --theme light|dark   Marker/outline palette (default: dark)
  --opaque             Solid white/black canvas instead of transparent PNG`);
  process.exit(1);
}

function parseArgs(argv: string[]): Args {
  let gedPath = '';
  let outputDir = '';
  const people: string[] = [];
  let scale = 2;
  let transparent = true;
  let theme: 'light' | 'dark' = 'dark';

  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--') continue;
    if (a === '--opaque') {
      transparent = false;
      continue;
    }
    if (a === '--ged' && argv[i + 1]) {
      gedPath = argv[++i]!;
      continue;
    }
    if ((a === '-o' || a === '--output') && argv[i + 1]) {
      outputDir = argv[++i]!;
      continue;
    }
    if (a === '--person' && argv[i + 1]) {
      people.push(argv[++i]!);
      continue;
    }
    if (a === '--people' && argv[i + 1]) {
      people.push(
        ...argv[++i]!.split(',')
          .map((s) => s.trim())
          .filter(Boolean)
      );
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
  if (people.length === 0) {
    console.error('Specify at least one --person or --people');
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

  if (!outputDir) {
    outputDir = resolve(process.cwd(), 'map-exports');
  }

  return {
    gedPath: resolvedGed,
    outputDir: resolve(outputDir),
    people,
    scale,
    transparent,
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
  transparent: boolean,
  theme: 'light' | 'dark'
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
        ANCESTRA_EXPORT_TRANSPARENT: transparent ? '1' : '0',
        ANCESTRA_EXPORT_THEME: theme,
      },
      stdio: ['ignore', 'pipe', 'pipe'],
    }
  );
}

function slugPart(name: string): string {
  return name
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-zA-Z0-9\u0400-\u04FF]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 48);
}

function personDirName(xref: string, displayName: string): string {
  return `${normalizeGedcomPersonId(xref)}-${slugPart(displayName)}`;
}

type MapTileMeta = {
  anchorId: string;
  kind: string;
  label: string;
  file: string;
  markerCount: number;
  countryCode: string;
};

async function waitForMapTiles(page: import('playwright').Page): Promise<void> {
  await page
    .waitForFunction(
      () => {
        const err = document.documentElement.dataset.mapError;
        if (err) return true;
        const rendered = document.documentElement.dataset.mapRendered;
        if (rendered === 'empty') return true;
        const need = Number(document.documentElement.dataset.mapSectionCount ?? 0);
        const ready = Number(document.documentElement.dataset.mapReadyCount ?? 0);
        return rendered === 'true' && need > 0 && ready >= need;
      },
      undefined,
      { timeout: 90_000 }
    )
    .catch(() => undefined);

  await page.waitForTimeout(1200);
}

async function collectMapTiles(page: import('playwright').Page): Promise<MapTileMeta[]> {
  return page.$$eval('[data-map-export-id]', (nodes) =>
    nodes.map((el) => ({
      anchorId: el.getAttribute('data-map-export-id') ?? '',
      kind: el.getAttribute('data-map-kind') ?? '',
      label: el.getAttribute('data-map-label') ?? '',
      file: el.getAttribute('data-map-file') ?? '',
      markerCount: Number(el.getAttribute('data-map-markers') ?? 0),
      countryCode: el.getAttribute('data-map-country') ?? '',
    }))
  );
}

async function exportPersonMaps(
  page: import('playwright').Page,
  baseUrl: string,
  personRef: string,
  personDir: string,
  transparent: boolean,
  theme: 'light' | 'dark'
): Promise<{ status: 'ok' | 'empty' | 'error'; tiles: MapTileMeta[] }> {
  const url = new URL('/tests/visual/map-harness.html', baseUrl);
  url.searchParams.set('ged', '__export__.ged');
  url.searchParams.set('person', personRef);
  url.searchParams.set('theme', theme);
  if (!transparent) url.searchParams.set('transparent', '0');

  await page.goto(url.toString(), { waitUntil: 'networkidle' });

  const err = await page.evaluate(() => document.documentElement.dataset.mapError ?? null);
  if (err) return { status: 'error', tiles: [] };

  const empty = await page.evaluate(() => document.documentElement.dataset.mapRendered === 'empty');
  if (empty) return { status: 'empty', tiles: [] };

  await waitForMapTiles(page);

  const tiles = await collectMapTiles(page);
  mkdirSync(personDir, { recursive: true });

  for (const tile of tiles) {
    if (!tile.file || !tile.anchorId) continue;
    const outPath = join(personDir, tile.file);
    await page.locator(`[data-map-export-id="${tile.anchorId}"]`).screenshot({
      path: outPath,
      scale: 'device',
      animations: 'disabled',
      omitBackground: transparent,
    });
    console.log(outPath);
  }

  return { status: tiles.length > 0 ? 'ok' : 'error', tiles };
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  mkdirSync(args.outputDir, { recursive: true });

  const tree = parseGedcom(readFileSync(args.gedPath, 'utf8'));
  const resolved: { ref: string; id: string; name: string }[] = [];
  for (const ref of args.people) {
    const id = resolveGedcomPersonId(tree, ref);
    if (!id) {
      console.error(`Skip unknown person: ${ref}`);
      continue;
    }
    resolved.push({
      ref: normalizeGedcomPersonId(ref),
      id,
      name: personDisplayName(tree.persons[id]),
    });
  }
  if (resolved.length === 0) process.exit(3);

  const manifest: MapExportManifest = {
    version: 1,
    gedcom: basename(args.gedPath),
    exportedAt: new Date().toISOString(),
    theme: args.theme,
    transparent: args.transparent,
    scale: args.scale,
    persons: [],
  };

  const port = await getFreePort();
  const baseUrl = `http://127.0.0.1:${port}`;
  const vite = startVite(port, args.gedPath, args.transparent, args.theme);

  let viteLog = '';
  vite.stderr?.on('data', (chunk: Buffer) => {
    viteLog += chunk.toString();
  });
  const killVite = () => {
    if (!vite.killed) vite.kill('SIGTERM');
  };

  try {
    await waitForServer(`${baseUrl}/tests/visual/map-harness.html`, 45_000);

    const browser = await chromium.launch();
    const context = await browser.newContext({
      deviceScaleFactor: args.scale,
      viewport: { width: 900, height: 600 },
    });
    const page = await context.newPage();

    for (const person of resolved) {
      const dirName = personDirName(person.ref, person.name);
      const personDir = join(args.outputDir, dirName);
      const { status, tiles } = await exportPersonMaps(
        page,
        baseUrl,
        person.ref,
        personDir,
        args.transparent,
        args.theme
      );

      if (status === 'empty') {
        console.error(`No map markers: ${person.ref} ${person.name}`);
        continue;
      }
      if (status === 'error') {
        console.error(`Export failed: ${person.ref} ${person.name}`);
        continue;
      }

      manifest.persons.push({
        gedcomXref: person.ref,
        displayName: person.name,
        personId: person.id,
        maps: tiles.map((t) => ({
          file: relative(args.outputDir, join(personDir, t.file)),
          anchorId: t.anchorId,
          kind: t.kind as MapExportManifest['persons'][0]['maps'][0]['kind'],
          regionLabel: t.label,
          regionId: t.anchorId.replace(/^map-(country|oblast|raion)-/, ''),
          countryCode: t.countryCode,
          markerCount: t.markerCount,
        })),
      });
    }

    await browser.close();

    const manifestPath = join(args.outputDir, 'manifest.json');
    writeFileSync(manifestPath, `${JSON.stringify(manifest, null, 2)}\n`, 'utf8');
    console.log(manifestPath);
  } finally {
    killVite();
    await new Promise((r) => vite.on('exit', () => r(undefined)));
    if (viteLog.trim()) console.error(viteLog.trim());
  }
}

void main().catch((err) => {
  console.error(err);
  process.exit(1);
});
