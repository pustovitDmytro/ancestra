/* eslint-disable react-refresh/only-export-components -- Playwright harness entry */
import { StrictMode, useEffect } from 'react';
import { createRoot } from 'react-dom/client';
import '@fontsource/montserrat/500.css';
import '@fontsource/montserrat/600.css';
import '@fontsource/montserrat/700.css';
import { MapPersonExportMaps } from '@/components/map/MapPersonExportMaps';
import { useMapMarkers } from '@/hooks/useMapMarkers';
import { loadAncestraExportFixturePlaces } from '@/lib/places/loadFixturePlaces';
import { resolveGedcomPersonId } from '@/lib/resolveGedcomPersonId';
import { parseMapTheme } from '@/lib/mapTheme';
import { parseTreeTheme } from '@/lib/treeTheme';
import { parseGedcom } from '@/services/gedcom';
import { useTreeStore } from '@/store/treeStore';
import type { PersonId } from '@/types';
import '@/index.css';
import './harness.css';

const EXPORT_GED_PLACEHOLDER = '__export__.ged';

function MapExportBody({
  personId,
  mapTheme,
}: {
  personId: PersonId;
  mapTheme: ReturnType<typeof parseMapTheme>;
}) {
  const tree = useTreeStore((s) => s.tree);
  const { markers, loading } = useMapMarkers(tree, personId);

  useEffect(() => {
    if (!loading && markers.length === 0) {
      document.documentElement.dataset.mapRendered = 'empty';
    }
  }, [loading, markers.length]);

  if (loading) return null;
  if (markers.length === 0) return null;

  return <MapPersonExportMaps markers={markers} theme={mapTheme} exportTransparent />;
}

async function bootstrap() {
  const params = new URLSearchParams(window.location.search);
  const useExportGed = Boolean(import.meta.env.ANCESTRA_EXPORT_GED_PATH);
  const ged = params.get('ged') ?? (useExportGed ? EXPORT_GED_PLACEHOLDER : null);
  const personRaw =
    params.get('person') ?? (import.meta.env.ANCESTRA_EXPORT_PERSON as string | undefined) ?? '';
  const transparent =
    params.get('transparent') !== '0' && import.meta.env.ANCESTRA_EXPORT_TRANSPARENT !== '0';
  const treeTheme = parseTreeTheme(
    params.get('theme') ?? (import.meta.env.ANCESTRA_EXPORT_THEME as string | undefined) ?? 'dark'
  );

  const root = document.getElementById('root');
  if (!root) return;

  if (!ged || ged.includes('/') || ged.includes('\\') || !ged.endsWith('.ged')) {
    root.textContent = 'Pass ?ged=<file>.ged&person=I30';
    document.documentElement.dataset.mapError = 'invalid-query';
    return;
  }
  if (!personRaw.trim()) {
    root.textContent = 'Pass ?person=<INDI id>';
    document.documentElement.dataset.mapError = 'missing-person';
    return;
  }

  const res = await fetch(`/ged/${encodeURIComponent(ged)}`);
  if (!res.ok) {
    root.textContent = `Failed to load ${ged}: ${res.status}`;
    document.documentElement.dataset.mapError = 'load-failed';
    return;
  }

  const fullTree = parseGedcom(await res.text());
  const personId = resolveGedcomPersonId(fullTree, personRaw);
  if (!personId) {
    root.textContent = `Unknown person: ${personRaw}`;
    document.documentElement.dataset.mapError = 'person-not-found';
    return;
  }

  await loadAncestraExportFixturePlaces();

  useTreeStore.getState().importTree(fullTree);
  useTreeStore.getState().setHydrated(true);

  if (transparent) {
    document.documentElement.dataset.exportTransparent = 'true';
  }

  createRoot(root).render(
    <StrictMode>
      <MapExportBody personId={personId} mapTheme={parseMapTheme(treeTheme)} />
    </StrictMode>
  );
}

void bootstrap();
