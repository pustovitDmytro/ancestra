import { useEffect, useId, useRef, useState } from 'react';
import type { Feature, FeatureCollection } from 'geojson';
import {
  cameraBounds,
  clipOutlineToMapBounds,
  MAP_FIT_MAX_ZOOM,
  outlineNeedsClip,
  type MapCameraMode,
} from '@/lib/places/mapCamera';
import { ensureMaplibreWorker } from '@/lib/maplibreSetup';
import { mapThemeTokens, type MapTheme } from '@/lib/mapTheme';
import type { MapMarker } from '@/lib/places/mapEvents';

type Props = {
  /** Stable key for map re-init (avoid duplicate canvases when outline object identity changes). */
  mapKey: string;
  outline: Feature | FeatureCollection;
  markers: MapMarker[];
  theme: MapTheme;
  height?: number;
  cameraMode?: MapCameraMode;
  countryCode?: string;
  /** PNG export: transparent MapLibre background, no chrome. */
  exportTransparent?: boolean;
  onExportReady?: () => void;
  onMarkerHover?: (marker: MapMarker | null, x: number, y: number) => void;
};

function lockMapView(instance: import('maplibre-gl').Map): void {
  instance.dragPan.disable();
  instance.scrollZoom.disable();
  instance.doubleClickZoom.disable();
  instance.touchZoomRotate.disable();
  instance.keyboard.disable();
  instance.boxZoom.disable();
  instance.dragRotate.disable();
}

function toFc(outline: Feature | FeatureCollection): FeatureCollection {
  return outline.type === 'FeatureCollection'
    ? outline
    : { type: 'FeatureCollection', features: [outline] };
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
  mapKey,
  outline,
  markers,
  theme,
  height = 320,
  cameraMode = 'country',
  countryCode,
  exportTransparent = false,
  onExportReady,
  onMarkerHover,
}: Props) {
  const containerRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<import('maplibre-gl').Map | null>(null);
  const markersRef = useRef(markers);
  const onHoverRef = useRef(onMarkerHover);
  const instanceId = useId().replace(/:/g, '');
  const [ready, setReady] = useState(false);

  useEffect(() => {
    markersRef.current = markers;
    onHoverRef.current = onMarkerHover;
  }, [markers, onMarkerHover]);

  useEffect(() => {
    let map: import('maplibre-gl').Map | null = null;
    let cancelled = false;

    (async () => {
      const maplibregl = await ensureMaplibreWorker();
      await import('maplibre-gl/dist/maplibre-gl.css');
      const container = containerRef.current;
      if (cancelled || !container) return;

      const fc = toFc(outline);
      const cameraOpts = countryCode ? { countryCode } : undefined;
      const bounds = cameraBounds(fc, markers, cameraMode, cameraOpts);
      const drawFc = outlineNeedsClip(fc, cameraOpts) ? clipOutlineToMapBounds(fc, bounds) : fc;
      const fitMaxZoom = MAP_FIT_MAX_ZOOM[cameraMode];
      const tokens = mapThemeTokens(theme);

      const instance = new maplibregl.Map({
        container,
        style: exportTransparent
          ? {
              version: 8,
              sources: {},
              layers: [
                {
                  id: 'export-bg',
                  type: 'background',
                  paint: { 'background-color': 'rgba(0,0,0,0)' },
                },
              ],
            }
          : { version: 8, sources: {}, layers: [] },
        bounds,
        fitBoundsOptions: {
          padding: cameraMode === 'country' ? 48 : 40,
          ...(fitMaxZoom != null ? { maxZoom: fitMaxZoom } : {}),
        },
        renderWorldCopies: false,
        interactive: Boolean(onMarkerHover),
        attributionControl: false,
        canvasContextAttributes: { preserveDrawingBuffer: true },
      });
      if (cancelled) {
        instance.remove();
        return;
      }
      map = instance;
      mapRef.current = instance;
      lockMapView(instance);

      instance.on('error', (e) => {
        console.error('MapLibre error', e.error);
      });

      instance.on('load', () => {
        if (cancelled) return;
        lockMapView(instance);
        instance.resize();
        instance.fitBounds(bounds, {
          padding: cameraMode === 'country' ? 48 : 40,
          duration: 0,
          ...(fitMaxZoom != null ? { maxZoom: fitMaxZoom } : {}),
        });
        instance.addSource(`outline-${instanceId}`, { type: 'geojson', data: drawFc });
        instance.addLayer({
          id: `outline-line-${instanceId}`,
          type: 'line',
          source: `outline-${instanceId}`,
          paint: { 'line-color': tokens.countryOutline, 'line-width': 2 },
        });
        instance.addSource(`pts-${instanceId}`, { type: 'geojson', data: markersFc(markers) });
        instance.addLayer({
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
        if (exportTransparent) {
          const canvas = instance.getCanvas();
          canvas.style.background = 'transparent';
        }
        setReady(true);
        container.dataset.mapReady = 'true';
        onExportReady?.();
      });

      instance.on('mousemove', (e) => {
        const cb = onHoverRef.current;
        if (!cb) return;
        const features = instance.queryRenderedFeatures(e.point, { layers: [`pts-${instanceId}`] });
        if (features.length === 0) {
          cb(null, 0, 0);
          return;
        }
        const idx = features[0]?.properties?.idx as number;
        const m = markersRef.current[idx];
        if (m) cb(m, e.point.x, e.point.y);
      });
      instance.on('mouseout', () => onHoverRef.current?.(null, 0, 0));
    })();

    return () => {
      cancelled = true;
      map?.remove();
      mapRef.current = null;
      setReady(false);
    };
    // Map init once per mapKey/theme; marker updates use setData in a separate effect.
    // eslint-disable-next-line react-hooks/exhaustive-deps -- maplibre lifecycle
  }, [mapKey, theme, cameraMode, instanceId]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map || !ready) return;
    const src = map.getSource(`pts-${instanceId}`) as
      import('maplibre-gl').GeoJSONSource | undefined;
    src?.setData(markersFc(markers));
  }, [markers, ready, instanceId]);

  return (
    <div
      ref={containerRef}
      className={
        exportTransparent
          ? 'ancestra-map-export ancestra-map-static w-[820px] max-w-full overflow-hidden bg-transparent'
          : 'ancestra-map-static w-full rounded-lg overflow-hidden'
      }
      style={{ height }}
    />
  );
}
