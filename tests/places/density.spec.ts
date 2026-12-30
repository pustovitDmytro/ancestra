import { describe, expect, it } from 'vitest';
import { isCrowded } from '@/lib/places/density';
import type { MapMarker } from '@/lib/places/mapEvents';

function m(lng: number, lat: number): MapMarker {
  return { lng, lat, events: [] };
}

describe('isCrowded', () => {
  it('returns false for a single marker', () => {
    expect(isCrowded([m(30, 50)], { radiusKm: 25, maxPointsInRadius: 3 })).toBe(false);
  });

  it('detects cluster within radius', () => {
    const markers = [
      m(30, 50),
      m(30.01, 50.01),
      m(30.02, 50.02),
      m(30.03, 50.03),
    ];
    expect(isCrowded(markers, { radiusKm: 25, maxPointsInRadius: 3 })).toBe(true);
  });

  it('returns false when markers are far apart', () => {
    expect(isCrowded([m(30, 50), m(34, 49)], { radiusKm: 5, maxPointsInRadius: 3 })).toBe(false);
  });
});