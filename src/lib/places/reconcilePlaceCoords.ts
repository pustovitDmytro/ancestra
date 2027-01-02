import {
  adminLabelMatchesHints,
  hintsForPlace,
  isNonUkraineGeocodePlace,
} from '@/lib/places/adminHints';
import {
  countryForCoord,
  findAdminUnit,
  loadNeAdmin0,
  loadUkrAdmin1,
  loadUkraineAdm0,
  regionLabel,
} from '@/lib/places/countryContext';
import { knownPlaceCoord } from '@/lib/places/knownPlaceCoords';
import { coordsFromRelatedPlaceKey } from '@/lib/places/placeCoordAliases';

/** Replace coords that sit in the wrong oblast vs GED admin hints. */
export async function reconcilePlaceCoords(
  keys: string[],
  coords: Map<string, { lat: number; lng: number }>,
  catalog: string[]
): Promise<void> {
  const needsHint = keys.some((k) => {
    const h = hintsForPlace(k, catalog);
    return Boolean(h.oblast || h.raion);
  });
  const needsForeign = keys.some(isNonUkraineGeocodePlace);
  if (!needsHint && !needsForeign) return;

  const [ukraine, neCountries, adm1] = await Promise.all([
    loadUkraineAdm0(),
    loadNeAdmin0(),
    needsHint ? loadUkrAdmin1() : Promise.resolve(null),
  ]);

  for (const key of keys) {
    if (isNonUkraineGeocodePlace(key)) {
      const current = coords.get(key);
      if (!current) continue;
      if (countryForCoord(current.lng, current.lat, ukraine, neCountries) === 'UKR') {
        const fixture = knownPlaceCoord(key);
        if (fixture) coords.set(key, fixture);
      }
      continue;
    }

    const hints = hintsForPlace(key, catalog);
    if (!hints.oblast && !hints.raion) continue;

    const current = coords.get(key);
    if (!current) continue;

    const at = findAdminUnit(current.lng, current.lat, adm1!);
    if (at && adminLabelMatchesHints(regionLabel(at), hints, 'oblast')) continue;

    const fixture = knownPlaceCoord(key);
    if (fixture) {
      coords.set(key, fixture);
      continue;
    }

    const alias = coordsFromRelatedPlaceKey(key, catalog, coords);
    if (alias) {
      const aliasUnit = findAdminUnit(alias.lng, alias.lat, adm1!);
      if (!aliasUnit || adminLabelMatchesHints(regionLabel(aliasUnit), hints, 'oblast')) {
        coords.set(key, alias);
      }
    }
  }
}
