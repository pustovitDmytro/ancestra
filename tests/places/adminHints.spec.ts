import { describe, expect, it } from 'vitest';
import {
  geocodeQueryWithHints,
  hintsForPlace,
  mergeHintsFromRelatedPlaces,
  scoreNominatimDisplay,
} from '@/lib/places/adminHints';
import { coordsFromRelatedPlaceKey } from '@/lib/places/placeCoordAliases';

const CATALOG = ['с. Щербані', 'с.Щербані  Летичівського р-ну Хмельницької обл.', 'м. Полтава'];

describe('adminHints', () => {
  it('pulls oblast/raion from longer sibling PLAC', () => {
    const hints = mergeHintsFromRelatedPlaces('с. Щербані', CATALOG);
    expect(hints.oblast).toBe('khmelnytskyi');
    expect(hints.raion).toBe('lietychiv');
  });

  it('prefers Khmelnytskyi Shcherbani over Poltava homonym', () => {
    const hints = hintsForPlace('с. Щербані', CATALOG);
    const poltava = 'Дальні Щербані, Полтавський район, Полтавська область, Україна';
    const khmel = 'Щербані, Летичівська громада, Хмельницький район, Хмельницька область, Україна';
    expect(scoreNominatimDisplay(poltava, hints)).toBeLessThan(scoreNominatimDisplay(khmel, hints));
  });

  it('builds enriched geocode query from hints', () => {
    const hints = hintsForPlace('с. Щербані', CATALOG);
    const q = geocodeQueryWithHints('с. Щербані', hints);
    expect(q).toMatch(/летичів/i);
    expect(q).toMatch(/хмельницьк/i);
  });
});

describe('coordsFromRelatedPlaceKey', () => {
  it('copies coords from fuller PLAC for the same village', () => {
    const coords = new Map<string, { lat: number; lng: number }>([
      ['с.Щербані  Летичівського р-ну Хмельницької обл.', { lat: 49.5242, lng: 27.5879 }],
    ]);
    const alias = coordsFromRelatedPlaceKey('с. Щербані', CATALOG, coords);
    expect(alias?.lng).toBeCloseTo(27.59, 1);
  });
});
