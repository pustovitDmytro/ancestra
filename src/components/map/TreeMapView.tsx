import { useState } from 'react';
import { useTreeStore } from '@/store/treeStore';
import { useMapMarkers } from '@/hooks/useMapMarkers';
import { useTheme } from '@/hooks/useTheme';
import { MapPlacesStack } from '@/components/map/MapPlacesStack';
import { parseMapTheme } from '@/lib/mapTheme';
import { geocodeMissingPlaces, type GeocodeProgress } from '@/lib/places/geocodeMissing';
import { allPlaceLabels } from '@/lib/places/placeCoordAliases';
import { clearPlaceCoordsCache } from '@/db/places';
import { downloadPlacesCsv } from '@/lib/places/exportPlacesCsv';

export function TreeMapView() {
  const tree = useTreeStore((s) => s.tree);
  const [appTheme] = useTheme();
  const mapTheme = parseMapTheme(appTheme);
  const { markers, missingPlaces, loading, refreshCoords } = useMapMarkers(tree);
  const [geocoding, setGeocoding] = useState(false);
  const [geoProgress, setGeoProgress] = useState<GeocodeProgress | null>(null);
  const [geoError, setGeoError] = useState<string | null>(null);
  const [exporting, setExporting] = useState(false);
  const [clearingCache, setClearingCache] = useState(false);

  async function runGeocode() {
    if (missingPlaces.length === 0 || geocoding) return;
    setGeocoding(true);
    setGeoError(null);
    try {
      const { resolved, failed } = await geocodeMissingPlaces(missingPlaces, {
        onProgress: setGeoProgress,
        relatedPlaces: allPlaceLabels(tree),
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

  async function exportCsv() {
    if (!tree || exporting) return;
    setExporting(true);
    try {
      await downloadPlacesCsv(tree);
    } finally {
      setExporting(false);
    }
  }

  async function clearGeocodeCache() {
    if (clearingCache) return;
    if (
      !confirm(
        'Очистити локальний кеш координат (IndexedDB)? LATI/LONG у GED не зміняться. Після цього можна знову «Геокодувати».'
      )
    ) {
      return;
    }
    setClearingCache(true);
    setGeoError(null);
    try {
      await clearPlaceCoordsCache();
      refreshCoords();
    } catch (e) {
      setGeoError(e instanceof Error ? e.message : 'Не вдалося очистити кеш');
    } finally {
      setClearingCache(false);
    }
  }

  return (
    <div className="flex h-full flex-col gap-4 overflow-y-auto p-4">
      <div>
        <h1 className="text-xl font-semibold">Map</h1>
        <p className="text-sm text-ink-muted">
          Країни зверху; області — від 2 точок; райони — за кучністю. Якщо карти зникли після
          старого геокоду — «Очистити кеш координат», потім «Геокодувати».
        </p>
      </div>
      {loading ? (
        <p className="text-sm text-ink-muted">Завантаження координат…</p>
      ) : (
        <>
          <div className="flex flex-col gap-2 rounded-lg border border-border bg-surface-muted/40 p-3 text-sm">
            {missingPlaces.length > 0 ? (
              <span className="text-amber-700 dark:text-amber-400">
                {missingPlaces.length} місць без координат (LATI/LONG у GED або кеш places).
              </span>
            ) : (
              <span className="text-ink-muted">
                Усі місця з дерева мають координати (GED або кеш).
              </span>
            )}
            <div className="flex flex-wrap items-center gap-2">
              {missingPlaces.length > 0 && (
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
              )}
              <button
                type="button"
                disabled={exporting}
                className="rounded-md border border-border bg-surface px-3 py-1.5 text-xs font-medium hover:bg-surface-muted disabled:opacity-50"
                onClick={() => void exportCsv()}
              >
                {exporting ? 'Експорт…' : 'Експорт локацій (CSV)'}
              </button>
              <button
                type="button"
                disabled={clearingCache}
                className="rounded-md border border-border px-3 py-1.5 text-xs text-ink-muted hover:bg-surface-muted hover:text-ink disabled:opacity-50"
                onClick={() => void clearGeocodeCache()}
              >
                {clearingCache ? 'Очищення…' : 'Очистити кеш геокодування'}
              </button>
            </div>
            <p className="text-xs text-ink-muted">
              CSV: унікальні рядки «місце» з дерева; lat/lng з GED (LATI/LONG) або з локального кешу
              після геокодування. Nominatim — ~1 запит/сек, координати зберігаються в IndexedDB.
            </p>
            {geoError ? (
              <p className="text-xs text-amber-700 dark:text-amber-400">{geoError}</p>
            ) : null}
          </div>
          <MapPlacesStack markers={markers} tree={tree} theme={mapTheme} />
        </>
      )}
    </div>
  );
}
