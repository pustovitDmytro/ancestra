import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import booleanPointInPolygon from '@turf/boolean-point-in-polygon';
import { point } from '@turf/helpers';
import { describe, expect, it } from 'vitest';
import type { Feature, FeatureCollection } from 'geojson';
import { russiaDisplayOutline, russiaOutlineWithoutCrimea } from '@/lib/places/russiaOutline';

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..');

function loadJson<T>(rel: string): T {
  return JSON.parse(readFileSync(join(root, rel), 'utf8')) as T;
}

const SIMFEROPOL = point([34.1, 44.95]);

describe('russiaOutlineWithoutCrimea', () => {
  it('excludes Crimea (Simferopol not inside RU outline)', () => {
    const ne = loadJson<FeatureCollection>('public/geo/ne_110m_admin_0_countries.geojson');
    const ua = loadJson<FeatureCollection>('public/geo/ukraine_cod_ab_adm0.geojson');
    const adm1 = loadJson<FeatureCollection>('public/geo/geoboundaries_ukr_adm1.geojson');
    const ru = ne.features.find(
      (f) => (f.properties as { ISO_A2?: string }).ISO_A2 === 'RU'
    ) as Feature;
    const crimea = adm1.features.find((f) =>
      /crimea/i.test(String((f.properties as { shapeName?: string }).shapeName))
    ) as Feature;
    const clipped = russiaOutlineWithoutCrimea(ru, ua.features[0] as Feature, crimea);
    expect(
      booleanPointInPolygon(SIMFEROPOL, clipped as Parameters<typeof booleanPointInPolygon>[1])
    ).toBe(false);
    const sevastopol = point([33.6, 44.9]);
    expect(
      booleanPointInPolygon(sevastopol, clipped as Parameters<typeof booleanPointInPolygon>[1])
    ).toBe(false);
  });
});

describe('russiaDisplayOutline', () => {
  it('does not reintroduce Crimea when slicing for western markers', () => {
    const ne = loadJson<FeatureCollection>('public/geo/ne_110m_admin_0_countries.geojson');
    const ua = loadJson<FeatureCollection>('public/geo/ukraine_cod_ab_adm0.geojson');
    const ru = ne.features.find(
      (f) => (f.properties as { ISO_A2?: string }).ISO_A2 === 'RU'
    ) as Feature;
    const adm1 = loadJson<FeatureCollection>('public/geo/geoboundaries_ukr_adm1.geojson');
    const crimea = adm1.features.find((f) =>
      /crimea/i.test(String((f.properties as { shapeName?: string }).shapeName))
    ) as Feature;
    const cut = russiaOutlineWithoutCrimea(ru, ua.features[0] as Feature, crimea);
    const fc = russiaDisplayOutline(cut, ua.features[0] as Feature, [
      { lng: 30.32, lat: 59.93, events: [] },
      { lng: 39.72, lat: 47.22, events: [] },
      { lng: 40.53, lat: 64.54, events: [] },
    ]);
    for (const f of fc.features) {
      expect(
        booleanPointInPolygon(SIMFEROPOL, f as Parameters<typeof booleanPointInPolygon>[1])
      ).toBe(false);
    }
    const kerch = point([33.46, 44.69]);
    for (const f of fc.features) {
      expect(booleanPointInPolygon(kerch, f as Parameters<typeof booleanPointInPolygon>[1])).toBe(
        false
      );
    }
    const lngs = fc.features.flatMap((f) => {
      const coords =
        f.geometry?.type === 'Polygon'
          ? f.geometry.coordinates[0]
          : f.geometry?.type === 'MultiPolygon'
            ? f.geometry.coordinates[0]?.[0]
            : [];
      return (coords ?? []).map((c) => c[0]!);
    });
    expect(Math.max(...lngs)).toBeGreaterThan(50);
  });
});
