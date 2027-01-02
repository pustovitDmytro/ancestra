import bboxClip from '@turf/bbox-clip';
import bbox from '@turf/bbox';
import type { Feature, FeatureCollection } from 'geojson';
import type { MapMarker } from '@/lib/places/mapEvents';
import { russiaCountryViewBounds } from '@/lib/places/russiaOutline';

export type LngLatBounds = [[number, number], [number, number]];
export type MapCameraMode = 'country' | 'region';

export type MapCameraOptions = {
  countryCode?: string;
};

/** Cap zoom-in when fitting; omit for country so tall states fit in short map tiles. */
export const MAP_FIT_MAX_ZOOM: Record<MapCameraMode, number | undefined> = {
  country: undefined,
  region: 12,
};

/** Region maps frame admin units; country maps fit the whole outline (plus markers). */
export function cameraBounds(
  outline: FeatureCollection,
  markers: MapMarker[],
  mode: MapCameraMode,
  options?: MapCameraOptions
): LngLatBounds {
  if (mode === 'country' && options?.countryCode === 'RU') {
    return padBounds(russiaCountryViewBounds(markers), 0.03);
  }

  const outlineBox = boundsFromOutline(outline);

  if (mode === 'region') {
    const markerBox = markers.length > 0 ? boundsFromMarkers(markers, 'tight') : outlineBox;
    return unionBounds(outlineBox, markerBox);
  }

  const lngSpan = outlineBox[1][0] - outlineBox[0][0];
  const wide = lngSpan > 100;
  if (wide) {
    if (markers.length > 0) {
      const markerBox = padBounds(boundsFromMarkers(markers, 'country'), 0.25);
      const merged = unionBounds(markerBox, WESTERN_RUSSIA_VIEW);
      return ensureMinSpan(merged, 18, 12);
    }
    return clampLngLatBounds(outlineBox);
  }
  let fitBox = outlineBox;
  if (markers.length > 0) {
    fitBox = unionBounds(fitBox, boundsFromMarkers(markers, 'country'));
  }
  return padBounds(fitBox, 0.04);
}

/** Clip country borders to the viewport so antimeridian-spanning polygons do not wrap on screen. */
export function clipOutlineToMapBounds(
  fc: FeatureCollection,
  viewBounds: LngLatBounds
): FeatureCollection {
  const clipBbox: [number, number, number, number] = [
    viewBounds[0][0],
    viewBounds[0][1],
    viewBounds[1][0],
    viewBounds[1][1],
  ];
  if (clipBbox[2] - clipBbox[0] < 0.5 || clipBbox[3] - clipBbox[1] < 0.5) return fc;

  const clipped: Feature[] = [];
  for (const f of fc.features) {
    try {
      const piece = bboxClip(f as Parameters<typeof bboxClip>[0], clipBbox) as Feature | null;
      if (piece?.geometry && piece.geometry.type !== 'GeometryCollection') {
        clipped.push(piece);
      }
    } catch {
      clipped.push(f);
    }
  }
  if (clipped.length === 0) return fc;
  return { type: 'FeatureCollection', features: clipped };
}

export function outlineNeedsClip(fc: FeatureCollection, options?: MapCameraOptions): boolean {
  if (options?.countryCode === 'RU') return false;
  if (!fc.features.length) return false;
  const [minX, , maxX] = bbox(fc);
  return maxX - minX > 80;
}

function boundsFromOutline(fc: FeatureCollection): LngLatBounds {
  if (!fc.features.length) {
    return [
      [0, 0],
      [1, 1],
    ];
  }
  const [minX, minY, maxX, maxY] = bbox(fc);
  return padBounds(
    [
      [minX, minY],
      [maxX, maxY],
    ],
    0.06
  );
}

function boundsFromMarkers(markers: MapMarker[], profile: 'country' | 'tight'): LngLatBounds {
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
  const lngSpan = maxLng - minLng;
  const latSpan = maxLat - minLat;
  const minPad = profile === 'tight' ? 0.12 : 0.35;
  const padLng = Math.max(minPad, lngSpan * 0.2 + 0.05);
  const padLat = Math.max(minPad, latSpan * 0.2 + 0.05);
  return [
    [minLng - padLng, Math.max(-85, minLat - padLat)],
    [maxLng + padLng, Math.min(85, maxLat + padLat)],
  ];
}

function padBounds(bounds: LngLatBounds, ratio: number): LngLatBounds {
  const [[minLng, minLat], [maxLng, maxLat]] = bounds;
  const padLng = Math.max(0.02, (maxLng - minLng) * ratio);
  const padLat = Math.max(0.02, (maxLat - minLat) * ratio);
  return [
    [minLng - padLng, minLat - padLat],
    [maxLng + padLng, maxLat + padLat],
  ];
}

function unionBounds(a: LngLatBounds, b: LngLatBounds): LngLatBounds {
  return [
    [Math.min(a[0][0], b[0][0]), Math.min(a[0][1], b[0][1])],
    [Math.max(a[1][0], b[1][0]), Math.max(a[1][1], b[1][1])],
  ];
}

/** Default window for European Russia country maps (markers are usually here). */
const WESTERN_RUSSIA_VIEW: LngLatBounds = [
  [19, 43],
  [48, 62],
];

function ensureMinSpan(bounds: LngLatBounds, minLng: number, minLat: number): LngLatBounds {
  const [[minX, minY], [maxX, maxY]] = bounds;
  const cLng = (minX + maxX) / 2;
  const cLat = (minY + maxY) / 2;
  const w = Math.max(maxX - minX, minLng);
  const h = Math.max(maxY - minY, minLat);
  return [
    [cLng - w / 2, cLat - h / 2],
    [cLng + w / 2, cLat + h / 2],
  ];
}

/** Shrink impossible lng spans when fitting huge admin outlines without markers. */
function clampLngLatBounds(bounds: LngLatBounds): LngLatBounds {
  const [[minLng, minLat], [maxLng, maxLat]] = bounds;
  const halfLng = Math.min(90, Math.max(25, (maxLng - minLng) / 4));
  const centerLng = maxLng > 90 && minLng < -90 ? 55 : (minLng + maxLng) / 2;
  return [
    [centerLng - halfLng, minLat],
    [centerLng + halfLng, maxLat],
  ];
}
