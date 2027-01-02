import { useEffect, useState } from 'react';
import { AncestraMap } from '@/components/map/AncestraMap';
import {
  MAP_DETAIL_DEFAULT_MAX_POINTS_IN_RADIUS,
  MAP_DETAIL_DEFAULT_RADIUS_KM,
} from '@/lib/places/density';
import { mapExportBasename } from '@/lib/places/mapExportFilename';
import type { MapMarker } from '@/lib/places/mapEvents';
import { resolveDetailMaps, type DetailMapSpec } from '@/lib/places/resolveDetailMaps';
import type { MapTheme } from '@/lib/mapTheme';

type Props = {
  markers: MapMarker[];
  theme: MapTheme;
  exportTransparent: boolean;
  onMapsResolved?: (maps: DetailMapSpec[]) => void;
};

const EXPORT_HEIGHT: Record<DetailMapSpec['kind'], number> = {
  country: 460,
  oblast: 400,
  raion: 380,
};

/** One transparent PNG per country / oblast / raion (harness & CLI export). */
export function MapPersonExportMaps({ markers, theme, exportTransparent, onMapsResolved }: Props) {
  const [maps, setMaps] = useState<DetailMapSpec[]>([]);
  const [readyCount, setReadyCount] = useState(0);

  useEffect(() => {
    let cancelled = false;
    resolveDetailMaps(markers, {
      radiusKm: MAP_DETAIL_DEFAULT_RADIUS_KM,
      maxPointsInRadius: MAP_DETAIL_DEFAULT_MAX_POINTS_IN_RADIUS,
    }).then((m) => {
      if (!cancelled) {
        setMaps(m);
        setReadyCount(0);
        onMapsResolved?.(m);
        if (typeof document !== 'undefined') {
          document.documentElement.dataset.mapSectionCount = String(m.length);
          document.documentElement.dataset.mapMarkers = String(markers.length);
          document.documentElement.dataset.mapResolved = 'true';
          document.documentElement.dataset.mapReadyCount = '0';
        }
      }
    });
    return () => {
      cancelled = true;
    };
  }, [markers, onMapsResolved]);

  useEffect(() => {
    if (typeof document === 'undefined') return;
    document.documentElement.dataset.mapReadyCount = String(readyCount);
    if (maps.length > 0 && readyCount >= maps.length) {
      document.documentElement.dataset.mapRendered = 'true';
    }
  }, [maps.length, readyCount]);

  function onMapReady() {
    setReadyCount((n) => n + 1);
  }

  if (markers.length === 0) return null;

  return (
    <div className="flex flex-col items-start gap-3" data-testid="map-export">
      {maps.map((spec) => (
        <div
          key={spec.anchorId}
          data-map-export-id={spec.anchorId}
          data-map-kind={spec.kind}
          data-map-label={spec.regionLabel}
          data-map-file={mapExportBasename(spec)}
          data-map-markers={String(spec.markers.length)}
          data-map-country={spec.countryCode}
          className="inline-block"
        >
          <AncestraMap
            mapKey={`${spec.anchorId}-export`}
            outline={spec.outline}
            markers={spec.markers}
            theme={theme}
            countryCode={spec.countryCode}
            height={EXPORT_HEIGHT[spec.kind]}
            cameraMode={spec.kind === 'country' ? 'country' : 'region'}
            exportTransparent={exportTransparent}
            onExportReady={onMapReady}
          />
        </div>
      ))}
    </div>
  );
}
