import {
  geocodeQueryWithHints,
  hintsForPlace,
  scoreNominatimDisplay,
} from '@/lib/places/adminHints';

const NOMINATIM_URL = 'https://nominatim.openstreetmap.org/search';
const USER_AGENT = 'Ancestra/0.1 (local family tree; maps feature)';

export type GeocodeHit = {
  lat: number;
  lng: number;
  displayName: string;
};

/** Build a Nominatim query from a GEDCOM PLAC string (Ukraine-first heuristics). */
export function geocodeQueryForPlace(place: string, relatedPlaces: string[] = []): string {
  const hints = hintsForPlace(place, relatedPlaces);
  return geocodeQueryWithHints(place, hints);
}

type NominatimRow = { lat: string; lon: string; display_name: string };

export async function geocodePlace(
  place: string,
  options?: { fetchImpl?: typeof fetch; relatedPlaces?: string[] }
): Promise<GeocodeHit | null> {
  const fetchFn = options?.fetchImpl ?? fetch;
  const catalog = options?.relatedPlaces ?? [];
  const hints = hintsForPlace(place, catalog);
  const q = geocodeQueryWithHints(place, hints);
  const url = `${NOMINATIM_URL}?${new URLSearchParams({
    format: 'json',
    limit: '8',
    q,
  })}`;
  const res = await fetchFn(url, {
    headers: { 'User-Agent': USER_AGENT, Accept: 'application/json' },
  });
  if (!res.ok) return null;
  const data = (await res.json()) as NominatimRow[];
  if (data.length === 0) return null;

  let best: NominatimRow | null = null;
  let bestScore = -Infinity;
  for (const row of data) {
    let score = scoreNominatimDisplay(row.display_name, hints);
    if (score === 0 && row === data[0]) score = 1;
    if (score > bestScore) {
      bestScore = score;
      best = row;
    }
  }
  if (!best || bestScore < -5) return null;

  const lat = Number(best.lat);
  const lng = Number(best.lon);
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) return null;
  return { lat, lng, displayName: best.display_name };
}

export function sleep(ms: number): Promise<void> {
  return new Promise((r) => setTimeout(r, ms));
}
