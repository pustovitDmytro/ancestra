import { db } from '@/db/index';

export type GeocodedPlace = {
  key: string;
  lat: number;
  lng: number;
  source?: string;
  updatedAt: number;
};

export async function getPlaceCoords(key: string): Promise<GeocodedPlace | undefined> {
  return db.places.get(key);
}

export async function getPlaceCoordsMany(keys: string[]): Promise<Map<string, GeocodedPlace>> {
  const rows = await db.places.bulkGet(keys);
  const out = new Map<string, GeocodedPlace>();
  keys.forEach((key, i) => {
    const row = rows[i];
    if (row) out.set(key, row);
  });
  return out;
}

export async function putPlaceCoords(row: GeocodedPlace): Promise<void> {
  await db.places.put(row);
}

export async function bulkPutPlaceCoords(rows: GeocodedPlace[]): Promise<void> {
  await db.places.bulkPut(rows);
}