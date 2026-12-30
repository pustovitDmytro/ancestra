const NOMINATIM_URL = 'https://nominatim.openstreetmap.org/search';
const USER_AGENT = 'Ancestra/0.1 (local family tree; maps feature)';

export type GeocodeHit = {
  lat: number;
  lng: number;
  displayName: string;
};

/** Build a Nominatim query from a GEDCOM PLAC string (Ukraine-first heuristics). */
export function geocodeQueryForPlace(place: string): string {
  const p = place.trim();
  if (!p) return p;
  if (/^рф\b|\(\?ростов\)|архангельськ|санкт-петербург|ленінград|england|russia/i.test(p)) {
    return p.replace(/\s+/g, ' ');
  }
  if (/[а-яіїєґ]/i.test(p) && !/україн/i.test(p)) {
    return `${p}, Україна`;
  }
  return p;
}

export async function geocodePlace(
  place: string,
  options?: { fetchImpl?: typeof fetch }
): Promise<GeocodeHit | null> {
  const fetchFn = options?.fetchImpl ?? fetch;
  const q = geocodeQueryForPlace(place);
  const url = `${NOMINATIM_URL}?${new URLSearchParams({
    format: 'json',
    limit: '1',
    q,
  })}`;
  const res = await fetchFn(url, {
    headers: { 'User-Agent': USER_AGENT, Accept: 'application/json' },
  });
  if (!res.ok) return null;
  const data = (await res.json()) as Array<{ lat: string; lon: string; display_name: string }>;
  const hit = data[0];
  if (!hit) return null;
  const lat = Number(hit.lat);
  const lng = Number(hit.lon);
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) return null;
  return { lat, lng, displayName: hit.display_name };
}

export function sleep(ms: number): Promise<void> {
  return new Promise((r) => setTimeout(r, ms));
}