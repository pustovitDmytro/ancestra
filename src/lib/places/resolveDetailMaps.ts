import type { DensityOptions } from '@/lib/places/density';
import { isCrowded } from '@/lib/places/density';
import type { MapMarker } from '@/lib/places/mapEvents';
import {
  countryForCoord,
  findAdminUnit,
  loadNeAdmin0,
  loadNeAdmin1,
  loadUkrAdmin1,
  loadUkrAdmin2,
  loadUkraineAdm0,
  regionId,
  regionLabel,
  type AdminFeature,
  type CountryCode,
} from '@/lib/places/countryContext';
import type { Feature } from 'geojson';

export type DetailMapSpec = {
  kind: 'country' | 'oblast' | 'raion';
  countryCode: CountryCode;
  regionId: string;
  regionLabel: string;
  outline: Feature;
  markers: MapMarker[];
  anchorId: string;
};

export async function resolveDetailMaps(
  markers: MapMarker[],
  density: DensityOptions
): Promise<DetailMapSpec[]> {
  if (markers.length === 0) return [];

  const [ukraine, neCountries, ukrAdm1, ukrAdm2, neAdm1] = await Promise.all([
    loadUkraineAdm0(),
    loadNeAdmin0(),
    loadUkrAdmin1(),
    loadUkrAdmin2(),
    loadNeAdmin1(),
  ]);

  const byCountry = new Map<CountryCode, MapMarker[]>();
  for (const m of markers) {
    const code = countryForCoord(m.lng, m.lat, ukraine, neCountries);
    if (!byCountry.has(code)) byCountry.set(code, []);
    byCountry.get(code)!.push(m);
  }

  const out: DetailMapSpec[] = [];

  for (const [code, countryMarkers] of byCountry) {
    const outline =
      code === 'UKR'
        ? ukraine.features[0]!
        : neCountries.features.find((f) => (f.properties as { ISO_A2?: string }).ISO_A2 === code);
    if (outline) {
      out.push({
        kind: 'country',
        countryCode: code,
        regionId: code,
        regionLabel: code === 'UKR' ? 'Ukraine' : ((outline.properties as { NAME?: string }).NAME ?? code),
        outline: outline as Feature,
        markers: countryMarkers,
        anchorId: `map-country-${code}`,
      });
    }

    if (code === 'UKR') {
      out.push(...ukraineRegionalMaps(countryMarkers, ukrAdm1, ukrAdm2, density));
    } else {
      out.push(...neOblastMaps(countryMarkers, neAdm1, code, density));
    }
  }

  return out;
}

function ukraineRegionalMaps(
  markers: MapMarker[],
  adm1: Awaited<ReturnType<typeof loadUkrAdmin1>>,
  adm2: Awaited<ReturnType<typeof loadUkrAdmin2>>,
  density: DensityOptions
): DetailMapSpec[] {
  const raionMaps: DetailMapSpec[] = [];
  const raionGroups = groupByAdmin(markers, adm2);
  for (const [id, { feature, list }] of raionGroups) {
    if (list.length === 0) continue;
    if (isCrowded(list, density)) {
      raionMaps.push({
        kind: 'raion',
        countryCode: 'UKR',
        regionId: id,
        regionLabel: regionLabel(feature as AdminFeature),
        outline: feature,
        markers: list,
        anchorId: `map-raion-${id}`,
      });
    }
  }

  const oblastMaps: DetailMapSpec[] = [];
  const oblastGroups = groupByAdmin(markers, adm1);
  for (const [id, { feature, list }] of oblastGroups) {
    if (list.length < 2) continue;
    if (isCrowded(list, density)) {
      oblastMaps.push({
        kind: 'oblast',
        countryCode: 'UKR',
        regionId: id,
        regionLabel: regionLabel(feature as AdminFeature),
        outline: feature,
        markers: list,
        anchorId: `map-oblast-${id}`,
      });
    }
  }

  return [...oblastMaps, ...raionMaps];
}

function neOblastMaps(
  markers: MapMarker[],
  adm1: Awaited<ReturnType<typeof loadNeAdmin1>>,
  countryCode: string,
  density: DensityOptions
): DetailMapSpec[] {
  const iso3 = countryCode === 'US' ? 'USA' : countryCode;
  const filtered = adm1.features.filter((f) => {
    const p = f.properties as { adm0_a3?: string; ADM0_A3?: string };
    return (p.adm0_a3 ?? p.ADM0_A3) === iso3;
  });
  const fc = { type: 'FeatureCollection' as const, features: filtered };
  const groups = groupByAdmin(markers, fc);
  const out: DetailMapSpec[] = [];
  for (const [id, { feature, list }] of groups) {
    if (list.length < 2) continue;
    if (isCrowded(list, density)) {
      out.push({
        kind: 'oblast',
        countryCode,
        regionId: id,
        regionLabel: regionLabel(feature as AdminFeature),
        outline: feature as Feature,
        markers: list,
        anchorId: `map-oblast-${id}`,
      });
    }
  }
  return out;
}

function groupByAdmin(
  markers: MapMarker[],
  fc: { features: Feature[] }
): Map<string, { feature: Feature; list: MapMarker[] }> {
  const map = new Map<string, { feature: Feature; list: MapMarker[] }>();
  for (const m of markers) {
    const f = findAdminUnit(m.lng, m.lat, { type: 'FeatureCollection', features: fc.features });
    if (!f) continue;
    const id = regionId(f);
    if (!map.has(id)) map.set(id, { feature: f as Feature, list: [] });
    map.get(id)!.list.push(m);
  }
  return map;
}