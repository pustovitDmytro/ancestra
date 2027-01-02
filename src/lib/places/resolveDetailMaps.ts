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
import type { Feature, FeatureCollection } from 'geojson';
import { adminLabelMatchesHints, hintsForPlace, oblastHints } from '@/lib/places/adminHints';
import { normalizePlaceKey } from '@/lib/places/normalizePlaceKey';
import {
  crimeaAdm1Feature,
  russiaDisplayOutline,
  russiaOutlineWithoutCrimea,
} from '@/lib/places/russiaOutline';
import { point } from '@turf/helpers';
import booleanPointInPolygon from '@turf/boolean-point-in-polygon';

let cachedRussiaOutline: Feature | null = null;

export type DetailMapSpec = {
  kind: 'country' | 'oblast' | 'raion';
  countryCode: CountryCode;
  regionId: string;
  regionLabel: string;
  outline: Feature | FeatureCollection;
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
    const outline = countryOutlineFeature(code, ukraine, neCountries, countryMarkers, ukrAdm1);
    if (outline) {
      out.push({
        kind: 'country',
        countryCode: code,
        regionId: code,
        regionLabel:
          code === 'UKR'
            ? 'Ukraine'
            : code === 'RU'
              ? 'Russia'
              : (((outline as Feature).properties as { NAME?: string } | undefined)?.NAME ?? code),
        outline,
        markers: countryMarkers,
        anchorId: `map-country-${code}`,
      });
    }

    if (code === 'UKR') {
      out.push(...ukraineRegionalMaps(countryMarkers, ukrAdm1, ukrAdm2, density));
    } else {
      out.push(...neOblastMaps(countryMarkers, neAdm1, code));
    }
  }

  return dedupeDetailMaps(out);
}

function countryOutlineFeature(
  code: CountryCode,
  ukraine: Awaited<ReturnType<typeof loadUkraineAdm0>>,
  neCountries: Awaited<ReturnType<typeof loadNeAdmin0>>,
  markers: MapMarker[],
  ukrAdm1: Awaited<ReturnType<typeof loadUkrAdmin1>>
): Feature | FeatureCollection | undefined {
  if (code === 'UKR') {
    return ukraine.features[0] as Feature | undefined;
  }
  const ne = neCountries.features.find(
    (f) => (f.properties as { ISO_A2?: string }).ISO_A2 === code
  ) as Feature | undefined;
  if (!ne) return undefined;
  if (code === 'RU' && ukraine.features[0]) {
    if (!cachedRussiaOutline) {
      cachedRussiaOutline = russiaOutlineWithoutCrimea(
        ne,
        ukraine.features[0] as Feature,
        crimeaAdm1Feature(ukrAdm1)
      );
    }
    return russiaDisplayOutline(cachedRussiaOutline, ukraine.features[0] as Feature, markers);
  }
  return ne;
}

function dedupeDetailMaps(specs: DetailMapSpec[]): DetailMapSpec[] {
  const seen = new Set<string>();
  const merged: DetailMapSpec[] = [];
  for (const spec of specs) {
    if (seen.has(spec.anchorId)) continue;
    seen.add(spec.anchorId);
    merged.push(spec);
  }
  return merged;
}

const ISO2_TO_ADM0_A3: Record<string, string> = {
  US: 'USA',
  RU: 'RUS',
  GB: 'GBR',
  CN: 'CHN',
  FR: 'FRA',
  DE: 'DEU',
  UA: 'UKR',
};

function adm0A3ForCountryCode(countryCode: string): string {
  return ISO2_TO_ADM0_A3[countryCode] ?? countryCode;
}

function ukraineRegionalMaps(
  markers: MapMarker[],
  adm1: Awaited<ReturnType<typeof loadUkrAdmin1>>,
  adm2: Awaited<ReturnType<typeof loadUkrAdmin2>>,
  density: DensityOptions
): DetailMapSpec[] {
  const raionMaps: DetailMapSpec[] = [];
  const raionGroups = groupByAdmin(markers, adm2, 'raion');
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
  const oblastGroups = groupByAdmin(markers, adm1, 'oblast');
  for (const [id, { feature, list }] of oblastGroups) {
    if (list.length < 2) continue;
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

  return [...oblastMaps, ...raionMaps];
}

function neOblastMaps(
  markers: MapMarker[],
  adm1: Awaited<ReturnType<typeof loadNeAdmin1>>,
  countryCode: string
): DetailMapSpec[] {
  const iso3 = adm0A3ForCountryCode(countryCode);
  const filtered = adm1.features.filter((f) => {
    const p = f.properties as { adm0_a3?: string; ADM0_A3?: string };
    return (p.adm0_a3 ?? p.ADM0_A3) === iso3;
  });
  const fc = { type: 'FeatureCollection' as const, features: filtered };
  const groups = groupByAdmin(markers, fc, 'oblast');
  const out: DetailMapSpec[] = [];
  for (const [id, { feature, list }] of groups) {
    if (list.length < 2) continue;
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
  return out;
}

function groupByAdmin(
  markers: MapMarker[],
  fc: { features: Feature[] },
  level: 'oblast' | 'raion'
): Map<string, { feature: Feature; list: MapMarker[] }> {
  const collection = { type: 'FeatureCollection' as const, features: fc.features };
  const map = new Map<string, { feature: Feature; list: MapMarker[] }>();
  for (const m of markers) {
    const f = findAdminUnitForMarker(m, collection, level);
    if (!f) continue;
    const id = regionId(f);
    if (!map.has(id)) map.set(id, { feature: f as Feature, list: [] });
    map.get(id)!.list.push(m);
  }
  return map;
}

function findAdminUnitForMarker(
  m: MapMarker,
  fc: { type: 'FeatureCollection'; features: Feature[] },
  level: 'oblast' | 'raion'
): AdminFeature | null {
  const catalog = [...new Set(m.events.map((e) => normalizePlaceKey(e.place)))];
  const hints = hintsForPlace(catalog[0] ?? '', catalog);
  const matchHints = level === 'oblast' ? oblastHints(hints) : hints;
  const byPoint = findAdminUnit(m.lng, m.lat, fc);
  if (byPoint && adminLabelMatchesHints(regionLabel(byPoint), matchHints, level)) {
    return byPoint;
  }
  if (matchHints.oblast || matchHints.raion) {
    const pt = point([m.lng, m.lat]);
    for (const f of fc.features) {
      const label = regionLabel(f as AdminFeature);
      if (!adminLabelMatchesHints(label, matchHints, level)) continue;
      try {
        if (booleanPointInPolygon(pt, f as AdminFeature)) return f as AdminFeature;
      } catch {
        /* ignore */
      }
    }
    return null;
  }
  return byPoint;
}
