import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import '@fontsource/montserrat/500.css';
import '@fontsource/montserrat/600.css';
import '@fontsource/montserrat/700.css';
import { FamilyTreeCanvas } from '@/components/tree/FamilyTreeCanvas';
import { captureDimensionsForTree } from '@/lib/captureDimensions';
import { resolveGedcomPersonId } from '@/lib/resolveGedcomPersonId';
import { computeLineage, filterTreeToIds } from '@/lib/treeOps';
import { parseGedcom } from '@/services/gedcom';
import { parseTreeTheme } from '@/lib/treeTheme';
import { useTreeStore } from '@/store/treeStore';
import '@/index.css';
import './harness.css';

const EXPORT_GED_PLACEHOLDER = '__export__.ged';

function applyCaptureSize(width: number, height: number) {
  const px = `${width}px`;
  const py = `${height}px`;
  document.documentElement.style.width = px;
  document.documentElement.style.height = py;
  document.body.style.width = px;
  document.body.style.height = py;
  const rootEl = document.getElementById('root');
  if (rootEl) {
    rootEl.style.width = px;
    rootEl.style.height = py;
  }
  document.documentElement.dataset.captureWidth = String(width);
  document.documentElement.dataset.captureHeight = String(height);
}

async function bootstrap() {
  const params = new URLSearchParams(window.location.search);
  const useExportGed = Boolean(import.meta.env.ANCESTRA_EXPORT_GED_PATH);
  const ged = params.get('ged') ?? (useExportGed ? EXPORT_GED_PLACEHOLDER : null);
  const mode =
    params.get('mode') ?? (import.meta.env.ANCESTRA_EXPORT_MODE as string | undefined) ?? 'full';
  const personRaw =
    params.get('person') ?? (import.meta.env.ANCESTRA_EXPORT_PERSON as string | undefined) ?? '';
  const transparentBackground =
    params.get('transparent') === '1' || import.meta.env.ANCESTRA_EXPORT_TRANSPARENT === '1';
  const treeTheme = parseTreeTheme(
    params.get('theme') ?? (import.meta.env.ANCESTRA_EXPORT_THEME as string | undefined) ?? 'dark'
  );

  const root = document.getElementById('root');
  if (!root) return;

  if (!ged || ged.includes('/') || ged.includes('\\') || !ged.endsWith('.ged')) {
    root.textContent = 'Pass ?ged=<filename>.ged';
    document.documentElement.dataset.treeError = 'invalid-query';
    return;
  }

  const res = await fetch(`/ged/${encodeURIComponent(ged)}`);
  if (!res.ok) {
    root.textContent = `Failed to load ${ged}: ${res.status}`;
    document.documentElement.dataset.treeError = 'load-failed';
    return;
  }

  const fullTree = parseGedcom(await res.text());
  let visibleTree = fullTree;
  let anchorId: string | undefined;

  if (mode === 'lineage') {
    const personId = resolveGedcomPersonId(fullTree, personRaw);
    if (!personId) {
      root.textContent = `Unknown person: ${personRaw || '(missing --person)'}`;
      document.documentElement.dataset.treeError = 'person-not-found';
      return;
    }
    const ids = computeLineage(fullTree, personId);
    visibleTree = filterTreeToIds(fullTree, ids);
    anchorId = personId;
  }

  const { width, height } = captureDimensionsForTree(visibleTree, { anchorId });
  applyCaptureSize(width, height);

  useTreeStore.getState().importTree(visibleTree);
  if (anchorId) {
    useTreeStore.getState().focusLineage(anchorId);
  }
  useTreeStore.getState().setHydrated(true);

  if (transparentBackground) {
    document.documentElement.dataset.exportTransparent = 'true';
  }

  createRoot(root).render(
    <StrictMode>
      <div className="h-full w-full" data-testid="tree-canvas">
        <FamilyTreeCanvas
          screenshotMode
          transparentBackground={transparentBackground}
          treeTheme={treeTheme}
        />
      </div>
    </StrictMode>
  );
}

void bootstrap();
