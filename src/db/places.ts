import { db } from '@/db/index';
import { normalizePlaceKey } from '@/lib/places/normalizePlaceKey';

export type GeocodedPlace = {
  key: string;
  lat: number;
  lng: number;
  source?: string;
  updatedAt: number;
};

export async function getPlaceCoords(key: string): Promise<GeocodedPlace | undefined> {
  return db.places.get(normalizePlaceKey(key));
}

export async function getPlaceCoordsMany(keys: string[]): Promise<Map<string, GeocodedPlace>> {
  const normalized = keys.map(normalizePlaceKey);
  const unique = [...new Set(normalized)];
  const rows = await db.places.bulkGet(unique);
  const byNorm = new Map<string, GeocodedPlace>();
  unique.forEach((nk, i) => {
    const row = rows[i];
    if (row) byNorm.set(nk, row);
  });
  const out = new Map<string, GeocodedPlace>();
  for (const key of keys) {
    const row = byNorm.get(normalizePlaceKey(key));
    if (row) out.set(key, row);
  }
  return out;
}

export async function putPlaceCoords(row: GeocodedPlace): Promise<void> {
  await db.places.put({ ...row, key: normalizePlaceKey(row.key) });
}

export async function bulkPutPlaceCoords(rows: GeocodedPlace[]): Promise<void> {
  await db.places.bulkPut(rows.map((r) => ({ ...r, key: normalizePlaceKey(r.key) })));
}

/** Clears Nominatim / manual geocode cache (not GED LATI/LONG). */
export async function clearPlaceCoordsCache(): Promise<void> {
  await db.places.clear();
}
