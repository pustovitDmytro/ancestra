import { useTreeStore } from '@/store/treeStore';
import { useMapMarkers } from '@/hooks/useMapMarkers';
import { useTheme } from '@/hooks/useTheme';
import { MapPlacesStack } from '@/components/map/MapPlacesStack';
import { parseMapTheme } from '@/lib/mapTheme';
import { loadWashingtonFixturePlaces } from '@/lib/places/loadFixturePlaces';

export function TreeMapView() {
  const tree = useTreeStore((s) => s.tree);
  const [appTheme] = useTheme();
  const mapTheme = parseMapTheme(appTheme);
  const { markers, missingPlaces, loading } = useMapMarkers(tree);

  return (
    <div className="flex h-full flex-col gap-4 overflow-y-auto p-4">
      <div>
        <h1 className="text-xl font-semibold">Map</h1>
        <p className="text-muted text-sm">
          Країни зверху; детальні карти областей і районів — за кучністю точок.
        </p>
      </div>
      {loading ? (
        <p className="text-sm text-ink-muted">Завантаження координат…</p>
      ) : (
        <>
          {missingPlaces.length > 0 && (
            <div className="flex flex-wrap items-center gap-2 text-sm text-amber-600/90">
              <span>
                {missingPlaces.length} місць без координат (LATI/LONG у GED або кеш places).
              </span>
              <button
                type="button"
                className="rounded-md border border-border px-2 py-1 text-xs hover:bg-surface-muted"
                onClick={() => void loadWashingtonFixturePlaces().then(() => window.location.reload())}
              >
                Demo: Washington fixture coords
              </button>
            </div>
          )}
          <MapPlacesStack markers={markers} tree={tree} theme={mapTheme} />
        </>
      )}
    </div>
  );
}