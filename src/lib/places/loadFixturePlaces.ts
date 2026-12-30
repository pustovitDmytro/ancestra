import { bulkPutPlaceCoords } from '@/db/places';
import { normalizePlaceKey } from '@/lib/places/normalizePlaceKey';

/** Seeds Dexie from bundled fixture JSON (Washington demo). */
export async function loadWashingtonFixturePlaces(): Promise<number> {
  const data = (await import('../../../tests/fixtures/washington-places.json')).default as Record<
    string,
    { lat: number; lng: number }
  >;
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