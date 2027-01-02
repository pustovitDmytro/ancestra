import difference from '@turf/difference';
import booleanPointInPolygon from '@turf/boolean-point-in-polygon';
import bbox from '@turf/bbox';
import { featureCollection, point } from '@turf/helpers';
import type { Feature, FeatureCollection, MultiPolygon, Polygon } from 'geojson';
import type { MapMarker } from '@/lib/places/mapEvents';
type LngLatBounds = [[number, number], [number, number]];

type PolyFc = FeatureCollection<Polygon | MultiPolygon>;

const INTL_UA_PROBE = point([34.1, 44.95]);
const CRIMEA_COAST_PROBE = point([33.6, 44.9]);
/** Skip NE 110m slivers (~Kerch / Azov); degrees across the smaller bbox side. */
const RU_DISPLAY_MIN_PART_SPAN_DEG = 0.45;
const BLACK_SEA_MICRO_BOX: [number, number, number, number] = [31.5, 43.5, 38.5, 47.5];

export function crimeaAdm1Feature(adm1: { features: Feature[] }): Feature | undefined {
  return adm1.features.find((f) =>
    /crimea/i.test(String((f.properties as { shapeName?: string }).shapeName ?? ''))
  ) as Feature | undefined;
}

/**
 * Natural Earth RU includes Crimea; subtract Ukraine ADM0 (COD-AB) and Crimea ADM1
 * (removes NE difference slivers on the peninsula).
 */
export function russiaOutlineWithoutCrimea(
  russia: Feature,
  ukraine: Feature,
  crimeaAdm1?: Feature
): Feature {
  let outline: Feature = russia;
  try {
    const cut = difference(featureCollection([russia, ukraine]) as unknown as PolyFc);
    if (cut?.geometry) outline = cut as Feature;
  } catch {
    /* keep russia */
  }
  if (crimeaAdm1) {
    try {
      const withoutCrimea = difference(
        featureCollection([outline, crimeaAdm1]) as unknown as PolyFc
      );
      if (withoutCrimea?.geometry) outline = withoutCrimea as Feature;
    } catch {
      /* ignore */
    }
  }
  return outline;
}

/** View window for RU country maps (markers + readable silhouette). */
export function russiaCountryViewBounds(markers: MapMarker[]): LngLatBounds {
  if (markers.length === 0) {
    return [
      [19, 43],
      [65, 72],
    ];
  }
  let minLng = Infinity;
  let minLat = Infinity;
  let maxLng = -Infinity;
  let maxLat = -Infinity;
  for (const m of markers) {
    minLng = Math.min(minLng, m.lng);
    maxLng = Math.max(maxLng, m.lng);
    minLat = Math.min(minLat, m.lat);
    maxLat = Math.max(maxLat, m.lat);
  }
  const lngPad = Math.max(6, (maxLng - minLng) * 0.45 + 4);
  const latPad = Math.max(4, (maxLat - minLat) * 0.45 + 3);
  return [
    [Math.max(18, minLng - lngPad), Math.max(41, minLat - latPad)],
    [Math.min(75, maxLng + lngPad + 12), Math.min(72, maxLat + latPad)],
  ];
}

/**
 * Draw Russia with internationally recognized borders: no UA territory, and only
 * polygons overlapping the marker window (avoids bbox-clip artifacts near Crimea).
 */
export function russiaDisplayOutline(
  internationalCut: Feature,
  ukraine: Feature,
  markers: MapMarker[]
): FeatureCollection {
  const view = russiaCountryViewBounds(markers);
  const parts = polygonParts(internationalCut);
  const features: Feature[] = [];

  for (const geom of parts) {
    const ring = { type: 'Feature' as const, properties: {}, geometry: geom };
    const [minX, minY, maxX, maxY] = bbox(ring);
    const spanDeg = Math.max(maxX - minX, maxY - minY);
    if (spanDeg < RU_DISPLAY_MIN_PART_SPAN_DEG) continue;
    if (microFragmentNearBlackSea([minX, minY, maxX, maxY], spanDeg)) continue;
    if (!bboxIntersectsView([minX, minY, maxX, maxY], view)) continue;
    if (booleanPointInPolygon(INTL_UA_PROBE, ring)) continue;
    if (booleanPointInPolygon(CRIMEA_COAST_PROBE, ring)) continue;
    const mid = point([(minX + maxX) / 2, (minY + maxY) / 2]);
    if (booleanPointInPolygon(mid, ukraine as Parameters<typeof booleanPointInPolygon>[1]))
      continue;
    features.push(ring);
  }

  if (features.length === 0) {
    return { type: 'FeatureCollection', features: [internationalCut] };
  }
  return { type: 'FeatureCollection', features };
}

function polygonParts(feature: Feature): Polygon[] {
  const g = feature.geometry;
  if (!g) return [];
  if (g.type === 'Polygon') return [g];
  if (g.type === 'MultiPolygon') {
    return g.coordinates.map((coords) => ({ type: 'Polygon' as const, coordinates: coords }));
  }
  return [];
}

function bboxIntersectsView(
  [minX, minY, maxX, maxY]: [number, number, number, number],
  view: LngLatBounds
): boolean {
  const [[vMinX, vMinY], [vMaxX, vMaxY]] = view;
  return !(maxX < vMinX || minX > vMaxX || maxY < vMinY || minY > vMaxY);
}

function microFragmentNearBlackSea(
  [minX, minY, maxX, maxY]: [number, number, number, number],
  spanDeg: number
): boolean {
  const [boxMinX, boxMinY, boxMaxX, boxMaxY] = BLACK_SEA_MICRO_BOX;
  if (maxX < boxMinX || minX > boxMaxX || maxY < boxMinY || minY > boxMaxY) return false;
  return spanDeg < 2;
}
