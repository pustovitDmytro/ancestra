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

The built assets are static; there is no service worker, so the app needs the server to load.

## Features

- **Tree** — pedigree layout around a proband: the direct ancestral line in the middle, collateral relatives beside it. Selecting a person and choosing **View only this lineage** narrows the tree to their ancestors and descendants; **Export lineage GEDCOM** then exports just that subtree.
- **People** — searchable catalog with filters by gender, living/deceased and photo, and sorting by name or birth year.
- **Events** — timeline of births, deaths, marriages, burials and other GEDCOM events, grouped by year and filterable by type.
- **Gender** — male / female / unknown per person; drives node colors, silhouettes and which side of a couple a person is drawn on.

## Stack

- React 18 + Vite + TypeScript  
- Tailwind CSS  
- Zustand (state + undo/redo)  
- Dexie.js (IndexedDB)  
- React Flow (`@xyflow/react`) for the graph  

## Data

- **Autosave**: every change is debounced and written to IndexedDB.  
- **Import**: GEDCOM (`.ged`) or JSON (same shape as **Export JSON**).  
- **Export**: JSON (primary) or GEDCOM.  
- **Sample**: toolbar **Load sample** or empty-state **Load sample tree** — or use `public/sample-tree.json`.

## GEDCOM

The parser supports a subset: individuals (`INDI`) with names (including a suffix such as `Jr`), sex, notes and life events (birth, death, burial, occupation, residence, `EVEN` and similar, with `DATE`, `PLAC` and `TYPE`), and families (`FAM`) with `HUSB`, `WIFE`, `CHIL` and family events such as marriage and divorce. `CONC`/`CONT` continuations and shared `NOTE` records are read; sources and media are ignored. Files are decoded by their `CHAR` header: UTF-8, UTF-16, ANSEL, windows-1251 and windows-1252. Export writes GEDCOM 5.5.1 in UTF-8 with people, families, notes and all stored events.

## Tests

```bash
npm test                      # vitest: GEDCOM round trip, date/event sync, layout invariants
npm run test:visual:install   # once: Playwright Chromium
npm run test:visual           # renders every fixture and saves screenshots to tmp/test_execution_results
```

Fixtures in `tests/fixtures/` are public sample trees (see `tests/fixtures/README.md`). Put private trees in `ged/` — it is git-ignored, and when present the tests also run the full layout checks on those files.

Every tree is held to the layout invariants (children below parents, partners side by side, each parent's family on its own side, the home person under their parents, no overlaps). A tree can make a rule impossible — for example when both parents descend from the same ancestors — and then the test skips that rule for that tree only. To see every violation and every such case:

```bash
npm run layout:report                        # all fixtures and ged/
npm run layout:report -- path/to/tree.ged    # one file
```
