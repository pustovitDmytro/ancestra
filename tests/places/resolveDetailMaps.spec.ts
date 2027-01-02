import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  MAP_DETAIL_DEFAULT_MAX_POINTS_IN_RADIUS,
  MAP_DETAIL_DEFAULT_RADIUS_KM,
} from '@/lib/places/density';
import type { MapMarker } from '@/lib/places/mapEvents';
import { resolveDetailMaps } from '@/lib/places/resolveDetailMaps';

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..', 'public', 'geo');

function geoJson(name: string): string {
  return readFileSync(join(root, name), 'utf8');
}

function marker(lng: number, lat: number, place: string): MapMarker {
  return {
    lng,
    lat,
    events: [
      {
        eventId: `e-${lng}-${lat}`,
        type: 'BIRT',
        typeLabel: 'Birth',
        place,
        personIds: ['p1'],
      },
    ],
  };
}

describe('resolveDetailMaps (ancestra-export-like)', () => {
  beforeEach(() => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: RequestInfo) => {
        const url = String(input);
        const file = url.includes('ukraine_cod')
          ? 'ukraine_cod_ab_adm0.geojson'
          : url.includes('ne_110m_admin_0')
            ? 'ne_110m_admin_0_countries.geojson'
            : url.includes('ne_110m_admin_1')
              ? 'ne_110m_admin_1_states_provinces.geojson'
              : url.includes('geoboundaries_ukr_adm1')
                ? 'geoboundaries_ukr_adm1.geojson'
                : url.includes('geoboundaries_ukr_adm2')
                  ? 'geoboundaries_ukr_adm2.geojson'
                  : null;
        if (!file) return new Response('', { status: 404 });
        return new Response(geoJson(file), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        });
      })
    );
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('includes Russia country map and Poltava oblast', async () => {
    const markers: MapMarker[] = [
      marker(33.43, 49.09, 'Кременчук'),
      marker(34.56, 49.59, 'м. Полтава'),
      marker(33.55, 49.12, 'с. Запсілля Кременчуцького району'),
      marker(37.62, 55.75, 'м. Москва'),
      marker(30.32, 59.93, 'м. Санкт-Петербург (Ленінград)'),
      marker(27.62, 49.6, 'Стара синява'),
      marker(27.59, 49.52, 'с.Щербані Летичівського р-ну Хмельницької обл.'),
    ];
    const maps = await resolveDetailMaps(markers, {
      radiusKm: MAP_DETAIL_DEFAULT_RADIUS_KM,
      maxPointsInRadius: MAP_DETAIL_DEFAULT_MAX_POINTS_IN_RADIUS,
    });
    const countries = maps.filter((m) => m.kind === 'country');
    expect(countries.some((m) => m.countryCode === 'RU')).toBe(true);
    expect(countries.some((m) => m.countryCode === 'UKR')).toBe(true);
    const oblasts = maps.filter((m) => m.kind === 'oblast');
    const poltava = oblasts.find((m) => /poltava/i.test(m.regionLabel));
    expect(poltava).toBeDefined();
    expect(poltava!.markers.length).toBeGreaterThanOrEqual(2);
    const khmel = oblasts.find((m) => /khmelnytskyi/i.test(m.regionLabel));
    expect(khmel).toBeDefined();
    expect(khmel!.markers.length).toBeGreaterThanOrEqual(2);
  });

  it('does not put Khmelnytskyi-labelled events into Poltava oblast when coords disagree', async () => {
    const markers: MapMarker[] = [
      marker(33.43, 49.09, 'с.Щербані Летичівського р-ну Хмельницької обл.'),
      marker(27.62, 49.6, 'смт Стара Синява Хмельницької обл'),
    ];
    const maps = await resolveDetailMaps(markers, {
      radiusKm: MAP_DETAIL_DEFAULT_RADIUS_KM,
      maxPointsInRadius: MAP_DETAIL_DEFAULT_MAX_POINTS_IN_RADIUS,
    });
    const oblasts = maps.filter((m) => m.kind === 'oblast' && m.countryCode === 'UKR');
    const poltava = oblasts.find((m) => /poltava/i.test(m.regionLabel));
    expect(poltava).toBeUndefined();
    const khmel = oblasts.find((m) => /khmelnytskyi/i.test(m.regionLabel));
    expect(khmel).toBeUndefined();
  });
});
