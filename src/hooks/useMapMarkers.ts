import { useCallback, useEffect, useState } from 'react';
import { collectPlaceEvents, groupMarkersByCoords } from '@/lib/places/mapEvents';
import { getPlaceCoordsMany } from '@/db/places';
import type { MapMarker } from '@/lib/places/mapEvents';
import type { PersonId, TreeState } from '@/types';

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