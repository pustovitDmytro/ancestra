import { useCallback, useEffect, useState } from 'react';
import distance from '@turf/distance';
import { point } from '@turf/helpers';
import { getPlaceCoordsMany } from '@/db/places';
import { collectPlaceEvents, groupMarkersByCoords } from '@/lib/places/mapEvents';
import { knownPlaceCoord } from '@/lib/places/knownPlaceCoords';
import { coordsFromRelatedPlaceKey } from '@/lib/places/placeCoordAliases';
import { reconcilePlaceCoords } from '@/lib/places/reconcilePlaceCoords';
import type { MapMarker } from '@/lib/places/mapEvents';
import type { PersonId, TreeState } from '@/types';

const ALIAS_REPLACE_MIN_KM = 35;

export function useMapMarkers(tree: TreeState, personId?: PersonId) {
  const [markers, setMarkers] = useState<MapMarker[]>([]);
  const [missingPlaces, setMissingPlaces] = useState<string[]>([]);
  const [loading, setLoading] = useState(true);
  const [cacheGeneration, setCacheGeneration] = useState(0);

  const refreshCoords = useCallback(() => {
    setCacheGeneration((n) => n + 1);
  }, []);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      setLoading(true);
      const rows = collectPlaceEvents(tree, personId);
      const keys = [...new Set(rows.map((r) => r.placeLabel))];
      const fromDb = await getPlaceCoordsMany(keys);
      const coords = new Map<string, { lat: number; lng: number }>();
      const missing: string[] = [];

      for (const row of rows) {
        const key = row.placeLabel;
        if (coords.has(key)) continue;
        const ev = row.event;
        if (ev.lat != null && ev.lng != null) {
          coords.set(key, { lat: ev.lat, lng: ev.lng });
          continue;
        }
        const cached = fromDb.get(key);
        if (cached) {
          coords.set(key, { lat: cached.lat, lng: cached.lng });
          continue;
        }
        if (!missing.includes(key)) missing.push(key);
      }

      applyPlaceCoordAliases(keys, coords);

      for (const key of keys) {
        if (coords.has(key)) continue;
        const known = knownPlaceCoord(key);
        if (known) coords.set(key, known);
      }

      await reconcilePlaceCoords(keys, coords, keys);

      if (!cancelled) {
        setMarkers(groupMarkersByCoords(rows, coords));
        setMissingPlaces(missing);
        setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [tree, personId, cacheGeneration]);

  return { markers, missingPlaces, loading, refreshCoords };
}

function applyPlaceCoordAliases(
  keys: string[],
  coords: Map<string, { lat: number; lng: number }>
): void {
  for (const key of keys) {
    const alias = coordsFromRelatedPlaceKey(key, keys, coords);
    if (!alias) continue;
    const current = coords.get(key);
    if (!current) {
      coords.set(key, alias);
      continue;
    }
    const km = distance(point([current.lng, current.lat]), point([alias.lng, alias.lat]), {
      units: 'kilometers',
    });
    if (km >= ALIAS_REPLACE_MIN_KM) coords.set(key, alias);
  }
}
