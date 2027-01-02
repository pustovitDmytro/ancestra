# Ancestra

A **local-first** family tree app: your data stays in the browser (IndexedDB). No backend, no account — a simple, Notion-inspired UI with dark mode, search, undo/redo, and GEDCOM / JSON import and export.

## Run locally

```bash
npm install
npm run dev
```

Open the URL shown in the terminal (usually `http://localhost:5173`).

## Build for production

```bash
npm run build
npm run preview
```

## Deployment

GitHub Actions ([`.github/workflows/pages.yml`](.github/workflows/pages.yml)) tests, builds and publishes the app to GitHub Pages:

- `master` → https://pustovitdmytro.github.io/ancestra/
- any other branch → `https://pustovitdmytro.github.io/ancestra/preview/<branch>/`; the preview is removed when the branch is deleted.

All of them share one origin, so a preview build keeps its data in its own IndexedDB database (`ancestra@<branch>`). Build info (CI number, commit, date) is in the header **ⓘ** About popover. Trees from the main site are not visible on a preview — use **Export JSON** / **Import**, or **Load sample**.

The built assets are static; there is no service worker, so the app needs the server to load.

## Features

- **Tree** — pedigree layout around a proband: the direct ancestral line in the middle, collateral relatives beside it. Selecting a person and choosing **View only this lineage** narrows the tree to their ancestors and descendants; **Export lineage GEDCOM** then exports just that subtree.
- **People** — searchable catalog with filters by gender, living/deceased and photo, and sorting by name or birth year.
- **Events** — timeline of births, deaths, marriages, burials and other GEDCOM events, grouped by year and filterable by type.
- **Gender** — male / female / unknown per person; drives node colors, silhouettes and which side of a couple a person is drawn on.

## Stack

- React 18 + Vite 8 + TypeScript (Node.js 20.19+ or 22.12+)
- Tailwind CSS
- Zustand (state + undo/redo)
- Dexie.js (IndexedDB)
- React Flow (`@xyflow/react`) for the graph

## Data

- **Autosave**: every change is debounced and written to IndexedDB, and flushed when the tab is hidden or closed. If saving fails (for example, storage is full) a banner says so — export JSON to keep your work.
- **One writer**: a second tab with Ancestra opens read-only, so two tabs never overwrite each other.
- **Photos** are downscaled to 512 px in the browser before they are stored.
- **Import**: GEDCOM (`.ged`) or JSON (same shape as **Export JSON**). Importing over an existing tree asks first and can be undone; broken links in a JSON file are dropped.
- **Export**: JSON (primary) or GEDCOM.
- **Sample**: toolbar **Load sample** or empty-state **Load sample tree** — or use `public/sample-tree.json`.

## GEDCOM

The parser supports a subset: individuals (`INDI`) with names (including a suffix such as `Jr`), sex, notes and life events (birth, death, burial, occupation, residence, `EVEN` and similar, with `DATE`, `PLAC` and `TYPE`), and families (`FAM`) with `HUSB`, `WIFE`, `CHIL` and family events such as marriage and divorce. `CONC`/`CONT` continuations and shared `NOTE` records are read; sources and media are ignored. Files are decoded by their `CHAR` header: UTF-8, UTF-16, ANSEL, windows-1251 and windows-1252. Export writes GEDCOM 5.5.1 in UTF-8 with people, families, notes and all stored events.

## Lint and format

```bash
npm run lint           # ESLint
npm run format         # Prettier, rewrites files
npm run format:check   # Prettier, check only
```

CI (GitHub Actions) runs lint, format check, build and unit tests on every push to `master` and on pull requests.

## Tests

```bash
npm test                      # vitest: GEDCOM round trip, date/event sync, layout invariants
npm run test:visual:install   # once: Playwright Chromium
npm run test:visual           # renders every fixture, compares public ones with their baseline
npx playwright test --update-snapshots   # accept an intended layout change
```

Visual baselines live in `tests/visual/ged-trees.spec.ts-snapshots/` and are taken on macOS; screenshots of every tree, private ones included, also go to `tmp/test_execution_results`. Visual tests do not run in CI because the baselines depend on the platform.

Fixtures in `tests/fixtures/` are public sample trees (see `tests/fixtures/README.md`). Put private trees in `ged/` — it is git-ignored, and when present the tests also run the full layout checks on those files.

Every tree is held to the layout invariants (children below parents, partners side by side, each parent's family on its own side, the home person under their parents, no overlaps). A tree can make a rule impossible — for example when both parents descend from the same ancestors — and then the test skips that rule for that tree only. To see every violation and every such case:

```bash
npm run layout:report                        # all fixtures and ged/
npm run layout:report -- path/to/tree.ged    # one file
```

## Maps

- **Map** tab: country outlines (Ukraine uses OCHA COD-AB boundaries), then oblast/raion detail maps when place markers cluster.
- Coordinates: GEDCOM `LATI`/`LONG`, Dexie `places` cache, or the Washington demo seed on the Map tab.
- `npm run map:export -- tree.ged --people I5,I17 -o ./map-exports` — transparent PNG per country/oblast/raion + `manifest.json` (Playwright harness).

Geo assets and attribution: `public/geo/README.md`.

## Export tree as PNG (CLI)

Renders the same pedigree view as the app (no minimap or zoom controls) and saves a PNG with a **transparent** background by default. Requires Playwright Chromium (`npm run test:visual:install`).

```bash
npm run tree:export -- path/to/tree.ged -o tree.png
npm run tree:export -- path/to/tree.ged --lineage --person I30 -o lineage.png
npm run tree:export -- path/to/tree.ged --lineage --person @I30@ --scale 2 -o out.png
npm run tree:export -- path/to/tree.ged --theme light -o print.png   # transparent, light palette (PDF)
npm run tree:export -- path/to/tree.ged --theme light --opaque -o light-bg.png
npm run tree:export -- path/to/tree.ged --opaque -o dark-bg.png      # dark solid canvas
```

`--lineage` exports ancestors and descendants of the given GEDCOM individual id only. Unknown ids exit with code 3.

## License

[MIT](LICENSE)
