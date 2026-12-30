import { useState } from 'react';
import { useTreeStore } from '@/store/treeStore';
import { useMapMarkers } from '@/hooks/useMapMarkers';
import { useTheme } from '@/hooks/useTheme';
import { MapPlacesStack } from '@/components/map/MapPlacesStack';
import { parseMapTheme } from '@/lib/mapTheme';
import {
  loadAncestraExportFixturePlaces,
  loadWashingtonFixturePlaces,
} from '@/lib/places/loadFixturePlaces';
import { geocodeMissingPlaces, type GeocodeProgress } from '@/lib/places/geocodeMissing';

export function TreeMapView() {
  const tree = useTreeStore((s) => s.tree);
  const [appTheme] = useTheme();
  const mapTheme = parseMapTheme(appTheme);
  const { markers, missingPlaces, loading, refreshCoords } = useMapMarkers(tree);
  const [geocoding, setGeocoding] = useState(false);
  const [geoProgress, setGeoProgress] = useState<GeocodeProgress | null>(null);
  const [geoError, setGeoError] = useState<string | null>(null);

  async function runGeocode() {
    if (missingPlaces.length === 0 || geocoding) return;
    setGeocoding(true);
    setGeoError(null);
    try {
      const { resolved, failed } = await geocodeMissingPlaces(missingPlaces, {
        onProgress: setGeoProgress,
      });
      refreshCoords();
      if (failed.length > 0) {
        setGeoError(`Не знайдено: ${failed.length}. Решта — ${resolved}.`);
      }
    } catch (e) {
      setGeoError(e instanceof Error ? e.message : 'Geocode failed');
    } finally {
      setGeocoding(false);
      setGeoProgress(null);
    }
  }

  async function loadFixture(loader: () => Promise<number>) {
    await loader();
    refreshCoords();
  }

  return (
    <div className="flex h-full flex-col gap-4 overflow-y-auto p-4">
      <div>
        <h1 className="text-xl font-semibold">Map</h1>
        <p className="text-sm text-ink-muted">
          Країни зверху; детальні карти областей і районів — за кучністю точок.
        </p>
      </div>
      {loading ? (
        <p className="text-sm text-ink-muted">Завантаження координат…</p>
      ) : (
        <>
          {missingPlaces.length > 0 && (
            <div className="flex flex-col gap-2 rounded-lg border border-border bg-surface-muted/40 p-3 text-sm">
              <span className="text-amber-700 dark:text-amber-400">
                {missingPlaces.length} місць без координат (LATI/LONG у GED або кеш places).
              </span>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  disabled={geocoding}
                  className="rounded-md border border-border bg-surface px-3 py-1.5 text-xs font-medium hover:bg-surface-muted disabled:opacity-50"
                  onClick={() => void runGeocode()}
                >
                  {geocoding
                    ? `Геокодування… ${geoProgress?.done ?? 0}/${geoProgress?.total ?? missingPlaces.length}`
                    : 'Геокодувати назви (Nominatim)'}
                </button>
                <button
                  type="button"
                  className="rounded-md border border-border px-2 py-1 text-xs hover:bg-surface-muted"
                  onClick={() => void loadFixture(loadAncestraExportFixturePlaces)}
                >
                  Кеш: ancestra-export (UA)
                </button>
                <button
                  type="button"
                  className="rounded-md border border-border px-2 py-1 text-xs hover:bg-surface-muted"
                  onClick={() => void loadFixture(loadWashingtonFixturePlaces)}
                >
                  Кеш: Washington demo
                </button>
              </div>
              <p className="text-xs text-ink-muted">
                Nominatim — ~1 запит/сек; дані зберігаються локально в IndexedDB. Для тесту UA:
                після імпорту свого GED натисни «Кеш: ancestra-export» (29 місць з твого дерева) або
                «Геокодувати назви».
              </p>
              {geoError ? <p className="text-xs text-amber-700 dark:text-amber-400">{geoError}</p> : null}
            </div>
          )}
          <MapPlacesStack markers={markers} tree={tree} theme={mapTheme} />
        </>
      )}
    </div>
  );
}