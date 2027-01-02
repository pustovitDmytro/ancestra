import { describe, expect, it, vi } from 'vitest';
import { geocodePlace, geocodeQueryForPlace } from '@/lib/places/geocodePlace';

describe('geocodeQueryForPlace', () => {
  it('appends Ukraine for Cyrillic placenames', () => {
    expect(geocodeQueryForPlace('м. Київ')).toContain('Україна');
    expect(geocodeQueryForPlace('Кременчук')).toContain('Україна');
  });

  it('enriches short village PLAC from related labels', () => {
    const q = geocodeQueryForPlace('с. Щербані', [
      'с.Щербані  Летичівського р-ну Хмельницької обл.',
    ]);
    expect(q).toMatch(/летичів/i);
    expect(q).toMatch(/хмельницьк/i);
  });

  it('does not force Ukraine for Leningrad-style labels', () => {
    expect(geocodeQueryForPlace('м. Санкт-Петербург (Ленінград)')).not.toContain('Україна');
  });
});

describe('geocodePlace', () => {
  it('parses nominatim JSON', async () => {
    const fetchImpl = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => [{ lat: '50.45', lon: '30.52', display_name: 'Kyiv' }],
    });
    const hit = await geocodePlace('Kyiv', { fetchImpl, relatedPlaces: [] });
    expect(hit?.lat).toBe(50.45);
    expect(hit?.lng).toBe(30.52);
    expect(fetchImpl).toHaveBeenCalledTimes(1);
  });
});
