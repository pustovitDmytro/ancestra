/** Stable cache key for GEDCOM PLAC strings */
export function normalizePlaceKey(place: string): string {
  return place.replace(/\s+/g, ' ').trim();
}
