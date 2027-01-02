import distance from '@turf/distance';
import { point } from '@turf/helpers';
import type { MapMarker } from '@/lib/places/mapEvents';

export type DensityOptions = {
  radiusKm: number;
  maxPointsInRadius: number;
};

export const MAP_DETAIL_DEFAULT_RADIUS_KM = 25;
export const MAP_DETAIL_DEFAULT_MAX_POINTS_IN_RADIUS = 3;

/** True when any marker has more than maxPointsInRadius neighbors within radiusKm (inclusive of self). */
export function isCrowded(markers: MapMarker[], opts: DensityOptions): boolean {
  if (markers.length < 2) return false;
  const { radiusKm, maxPointsInRadius } = opts;
  for (let i = 0; i < markers.length; i++) {
    const a = markers[i]!;
    const ap = point([a.lng, a.lat]);
    let count = 0;
    for (let j = 0; j < markers.length; j++) {
      const b = markers[j]!;
      const d = distance(ap, point([b.lng, b.lat]), { units: 'kilometers' });
      if (d <= radiusKm) count++;
    }
    if (count > maxPointsInRadius) return true;
  }
  return false;
}
