import { adminHintsFromPlace, hintsForPlace, villageStem } from '@/lib/places/adminHints';
import { normalizePlaceKey } from '@/lib/places/normalizePlaceKey';
import { collectPlaceEvents } from '@/lib/places/mapEvents';
import type { TreeState } from '@/types';

export function allPlaceLabels(tree: TreeState): string[] {
  const rows = collectPlaceEvents(tree);
  return [...new Set(rows.map((r) => r.placeLabel))];
}

/** Copy coords from a richer PLAC with same village + compatible admin hints. */
export function coordsFromRelatedPlaceKey(
  place: string,
  catalog: string[],
  coordsByKey: Map<string, { lat: number; lng: number }>
): { lat: number; lng: number } | null {
  const stem = villageStem(place);
  if (!stem) return null;
  const want = hintsForPlace(place, catalog);
  if (!want.oblast && !want.raion) return null;

  let best: { lat: number; lng: number } | null = null;
  let bestScore = 0;
  for (const key of catalog) {
    if (key === place) continue;
    if (!key.toLowerCase().includes(stem)) continue;
    const c = coordsByKey.get(key);
    if (!c) continue;
    const h = adminHintsFromPlace(key);
    let score = 0;
    if (want.oblast && h.oblast === want.oblast) score += 3;
    if (want.raion && h.raion === want.raion) score += 2;
    if (key.length > place.length) score += 1;
    if (score > bestScore) {
      bestScore = score;
      best = c;
    }
  }
  return bestScore >= 3 ? best : null;
}

export function normalizeCatalogKeys(places: string[]): string[] {
  return [...new Set(places.map(normalizePlaceKey))];
}
