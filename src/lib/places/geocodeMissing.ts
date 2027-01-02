import { putPlaceCoords } from '@/db/places';
import { normalizePlaceKey } from '@/lib/places/normalizePlaceKey';
import { geocodePlace, sleep } from '@/lib/places/geocodePlace';

const NOMINATIM_GAP_MS = 1100;

export type GeocodeProgress = {
  done: number;
  total: number;
  place: string;
  status: 'ok' | 'miss' | 'error';
};

export async function geocodeMissingPlaces(
  places: string[],
  options?: {
    onProgress?: (p: GeocodeProgress) => void;
    fetchImpl?: typeof fetch;
    /** All PLAC labels in the tree — used to disambiguate homonym villages. */
    relatedPlaces?: string[];
  }
): Promise<{ resolved: number; failed: string[] }> {
  const unique = [...new Set(places.map(normalizePlaceKey))];
  const catalog = options?.relatedPlaces ?? unique;
  const failed: string[] = [];
  let resolved = 0;

  for (let i = 0; i < unique.length; i++) {
    const place = unique[i]!;
    try {
      const hit = await geocodePlace(place, {
        fetchImpl: options?.fetchImpl,
        relatedPlaces: catalog,
      });
      if (hit) {
        await putPlaceCoords({
          key: place,
          lat: hit.lat,
          lng: hit.lng,
          source: 'nominatim',
          updatedAt: Date.now(),
        });
        resolved++;
        options?.onProgress?.({ done: i + 1, total: unique.length, place, status: 'ok' });
      } else {
        failed.push(place);
        options?.onProgress?.({ done: i + 1, total: unique.length, place, status: 'miss' });
      }
    } catch {
      failed.push(place);
      options?.onProgress?.({ done: i + 1, total: unique.length, place, status: 'error' });
    }
    if (i < unique.length - 1) await sleep(NOMINATIM_GAP_MS);
  }

  return { resolved, failed };
}
