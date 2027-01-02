import booleanPointInPolygon from '@turf/boolean-point-in-polygon';
import { point } from '@turf/helpers';
import type { Feature, FeatureCollection } from 'geojson';

export type CountryCode = 'UKR' | string;

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export type AdminFeature = Feature<any, Record<string, unknown>>;

const cache = new Map<string, FeatureCollection>();

async function loadJson<T>(url: string): Promise<T> {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`Failed to load ${url}: ${res.status}`);
  return res.json() as Promise<T>;
}

export async function loadNeAdmin0(): Promise<FeatureCollection> {
  const key = 'ne-adm0';
  if (!cache.has(key)) {
    cache.set(key, await loadJson('/geo/ne_110m_admin_0_countries.geojson'));
  }
  return cache.get(key)!;
}

export async function loadNeAdmin1(): Promise<FeatureCollection> {
  const key = 'ne-adm1';
  if (!cache.has(key)) {
    cache.set(key, await loadJson('/geo/ne_110m_admin_1_states_provinces.geojson'));
  }
  return cache.get(key)!;
}

export async function loadUkraineAdm0(): Promise<FeatureCollection> {
  const key = 'ukr-adm0';
  if (!cache.has(key)) {
    cache.set(key, await loadJson('/geo/ukraine_cod_ab_adm0.geojson'));
  }
  return cache.get(key)!;
}

export async function loadUkrAdmin1(): Promise<FeatureCollection> {
  const key = 'ukr-adm1';
  if (!cache.has(key)) {
    cache.set(key, await loadJson('/geo/geoboundaries_ukr_adm1.geojson'));
  }
  return cache.get(key)!;
}

export async function loadUkrAdmin2(): Promise<FeatureCollection> {
  const key = 'ukr-adm2';
  if (!cache.has(key)) {
    cache.set(key, await loadJson('/geo/geoboundaries_ukr_adm2.geojson'));
  }
  return cache.get(key)!;
}

export function countryForCoord(
  lng: number,
  lat: number,
  ukraineFc: FeatureCollection,
  neFc: FeatureCollection
): CountryCode {
  const pt = point([lng, lat]);
  const ua = ukraineFc.features[0];
  if (ua && booleanPointInPolygon(pt, ua as AdminFeature)) return 'UKR';
  for (const f of neFc.features) {
    const iso = (f.properties as { ISO_A2?: string })?.ISO_A2;
    if (!iso || iso === '-99') continue;
    try {
      if (booleanPointInPolygon(pt, f as AdminFeature)) return iso;
    } catch {
      /* skip bad geom */
    }
  }
  return 'UNK';
}

export async function countryOutlineForCode(code: CountryCode): Promise<FeatureCollection> {
  if (code === 'UKR') return loadUkraineAdm0();
  const ne = await loadNeAdmin0();
  const feature = ne.features.find((f) => {
    const p = f.properties as { ISO_A2?: string; ADM0_A3?: string };
    return p.ISO_A2 === code || p.ADM0_A3 === code;
  });
  if (!feature) return { type: 'FeatureCollection', features: [] };
  return { type: 'FeatureCollection', features: [feature] };
}

export function featureBounds(fc: FeatureCollection): [[number, number], [number, number]] {
  const g = fc.features[0]?.geometry;
  if (!g)
    return [
      [0, 0],
      [1, 1],
    ];
  const coords: number[][] = [];
  if (g.type === 'Polygon') {
    for (const c of g.coordinates[0] ?? []) coords.push([c[0], c[1]]);
  } else if (g.type === 'MultiPolygon') {
    for (const poly of g.coordinates) {
      for (const c of poly[0] ?? []) coords.push([c[0], c[1]]);
    }
  }
  const lngs = coords.map((c) => c[0]!);
  const lats = coords.map((c) => c[1]!);
  return [
    [Math.min(...lngs), Math.min(...lats)],
    [Math.max(...lngs), Math.max(...lats)],
  ];
}

export function findAdminUnit(
  lng: number,
  lat: number,
  fc: FeatureCollection
): AdminFeature | null {
  const pt = point([lng, lat]);
  for (const f of fc.features) {
    try {
      if (booleanPointInPolygon(pt, f as AdminFeature)) return f as AdminFeature;
    } catch {
      /* ignore */
    }
  }
  return null;
}

export function regionId(f: AdminFeature): string {
  const p = f.properties ?? {};
  return (p.shapeID ?? p.adm1_name ?? p.adm2_name ?? p.NAME ?? 'region') as string;
}

export function regionLabel(f: AdminFeature): string {
  const p = f.properties ?? {};
  const name = p.shapeName ?? p.adm1_name ?? p.adm2_name ?? p.NAME ?? 'Region';
  return String(name).trim();
}
