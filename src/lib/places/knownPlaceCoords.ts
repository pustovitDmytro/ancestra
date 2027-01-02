import { normalizePlaceKey } from '@/lib/places/normalizePlaceKey';
import raw from '../../../tests/fixtures/ancestra-export-places.json';

const byNorm = new Map<string, { lat: number; lng: number }>();

for (const [place, coords] of Object.entries(raw as Record<string, { lat: number; lng: number }>)) {
  byNorm.set(normalizePlaceKey(place), coords);
}

/** Bundled coords for the main `ancestra-export.ged` tree (fallback when cache misses). */
export function knownPlaceCoord(place: string): { lat: number; lng: number } | undefined {
  return byNorm.get(normalizePlaceKey(place));
}
