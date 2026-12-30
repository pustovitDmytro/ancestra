import { useEffect, useId, useRef, useState } from 'react';
import type { Feature, FeatureCollection } from 'geojson';
import { featureBounds } from '@/lib/places/countryContext';
import { mapThemeTokens, type MapTheme } from '@/lib/mapTheme';
import type { MapMarker } from '@/lib/places/mapEvents';

type Props = {
  outline: Feature | FeatureCollection;
  markers: MapMarker[];
  theme: MapTheme;
  height?: number;
  interactive?: boolean;
  onMarkerHover?: (marker: MapMarker | null, x: number, y: number) => void;
};

function toFc(outline: Feature | FeatureCollection): FeatureCollection {
  return outline.type === 'FeatureCollection' ? outline : { type: 'FeatureCollection', features: [outline] };
}

function markersFc(markers: MapMarker[]): FeatureCollection {
  return {
    type: 'FeatureCollection',
    features: markers.map((m, i) => ({
      type: 'Feature',
      id: i,
      properties: { idx: i },
      geometry: { type: 'Point', coordinates: [m.lng, m.lat] },
    })),
  };
}

export function AncestraMap({
  outline,
  markers,
  theme,
  height = 320,
  interactive = true,
  onMarkerHover,
}: Props) {
  const containerRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<import('maplibre-gl').Map | null>(null);
  const markersRef = useRef(markers);
  markersRef.current = markers;
  const onHoverRef = useRef(onMarkerHover);
  onHoverRef.current = onMarkerHover;
  const instanceId = useId().replace(/:/g, '');
  const [ready, setReady] = useState(false);

  useEffect(() => {
    let map: import('maplibre-gl').Map | null = null;
    let cancelled = false;

    (async () => {
      const maplibregl = await import('maplibre-gl');
      await import('maplibre-gl/dist/maplibre-gl.css');
      if (cancelled || !containerRef.current) return;

      const fc = toFc(outline);
      const bounds = featureBounds(fc);
      const tokens = mapThemeTokens(theme);

      map = new maplibregl.Map({
        container: containerRef.current,
        style: { version: 8, sources: {}, layers: [] },
        bounds,
        fitBoundsOptions: { padding: 32 },
        interactive,
        attributionControl: false,
        canvasContextAttributes: { preserveDrawingBuffer: true },
      });
      mapRef.current = map;

      map.on('load', () => {
        if (!map) return;
        map.addSource(`outline-${instanceId}`, { type: 'geojson', data: fc });
        map.addLayer({
          id: `outline-line-${instanceId}`,
          type: 'line',
          source: `outline-${instanceId}`,
          paint: { 'line-color': tokens.countryOutline, 'line-width': 2 },
        });
        map.addSource(`pts-${instanceId}`, { type: 'geojson', data: markersFc(markers) });
        map.addLayer({
          id: `pts-${instanceId}`,
          type: 'circle',
          source: `pts-${instanceId}`,
          paint: {
            'circle-radius': 6,
            'circle-color': tokens.markerFill,
            'circle-stroke-width': 1.5,
            'circle-stroke-color': tokens.markerStroke,
          },
        });
        setReady(true);
      });

      if (interactive) {
        map.on('mousemove', (e) => {
          if (!map) return;
          const cb = onHoverRef.current;
          if (!cb) return;
          const features = map.queryRenderedFeatures(e.point, { layers: [`pts-${instanceId}`] });
          if (features.length === 0) {
            cb(null, 0, 0);
            return;
          }
          const idx = features[0]?.properties?.idx as number;
          const m = markersRef.current[idx];
          if (m) cb(m, e.point.x, e.point.y);
        });
        map.on('mouseout', () => onHoverRef.current?.(null, 0, 0));
      }
    })();

    return () => {
      cancelled = true;
      map?.remove();
      mapRef.current = null;
      setReady(false);
    };
    // Map init once per outline/theme; marker updates use setData in a separate effect.
    // eslint-disable-next-line react-hooks/exhaustive-deps -- maplibre lifecycle
  }, [outline, theme, interactive, instanceId]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map || !ready) return;
    const src = map.getSource(`pts-${instanceId}`) as import('maplibre-gl').GeoJSONSource | undefined;
    src?.setData(markersFc(markers));
  }, [markers, ready, instanceId]);

  return <div ref={containerRef} className="w-full rounded-lg overflow-hidden" style={{ height }} />;
}