import { bulkPutPlaceCoords } from '@/db/places';
import { normalizePlaceKey } from '@/lib/places/normalizePlaceKey';

type FixtureRow = { lat: number; lng: number };

async function loadPlacesFixture(
  loader: () => Promise<{ default: Record<string, FixtureRow> }>
): Promise<number> {
  const data = (await loader()).default;
  const now = Date.now();
  const rows = Object.entries(data).map(([place, c]) => ({
    key: normalizePlaceKey(place),
    lat: c.lat,
    lng: c.lng,
    source: 'fixture',
    updatedAt: now,
  }));
  await bulkPutPlaceCoords(rows);
  return rows.length;
}

/** Seeds Dexie from bundled fixture JSON (Washington demo). */
export function loadWashingtonFixturePlaces(): Promise<number> {
  return loadPlacesFixture(() => import('../../../tests/fixtures/washington-places.json'));
}

/** Cached coords for `tests/fixtures/ancestra-export.ged` (Ukraine tree). */
export function loadAncestraExportFixturePlaces(): Promise<number> {
  return loadPlacesFixture(() => import('../../../tests/fixtures/ancestra-export-places.json'));
}
