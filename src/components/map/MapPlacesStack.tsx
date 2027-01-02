import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { AncestraMap } from '@/components/map/AncestraMap';
import { MapEventTooltip } from '@/components/map/MapEventTooltip';
import {
  MAP_DETAIL_DEFAULT_MAX_POINTS_IN_RADIUS,
  MAP_DETAIL_DEFAULT_RADIUS_KM,
} from '@/lib/places/density';
import type { MapMarker } from '@/lib/places/mapEvents';
import { resolveDetailMaps, type DetailMapSpec } from '@/lib/places/resolveDetailMaps';
import type { MapTheme } from '@/lib/mapTheme';
import type { TreeState } from '@/types';

type Props = {
  markers: MapMarker[];
  tree: TreeState;
  theme: MapTheme;
  /** Called after resolveDetailMaps finishes (export harness). */
  onMapsResolved?: (maps: DetailMapSpec[]) => void;
};

export function MapPlacesStack({ markers, tree, theme, onMapsResolved }: Props) {
  const [maps, setMaps] = useState<DetailMapSpec[]>([]);
  const [hover, setHover] = useState<{ marker: MapMarker; x: number; y: number } | null>(null);
  const [query, setQuery] = useState('');

  useEffect(() => {
    let cancelled = false;
    resolveDetailMaps(markers, {
      radiusKm: MAP_DETAIL_DEFAULT_RADIUS_KM,
      maxPointsInRadius: MAP_DETAIL_DEFAULT_MAX_POINTS_IN_RADIUS,
    }).then((m) => {
      if (!cancelled) {
        setMaps(m);
        onMapsResolved?.(m);
        if (typeof document !== 'undefined') {
          document.documentElement.dataset.mapSectionCount = String(m.length);
          document.documentElement.dataset.mapMarkers = String(markers.length);
          document.documentElement.dataset.mapResolved = 'true';
        }
      }
    });
    return () => {
      cancelled = true;
    };
  }, [markers, onMapsResolved]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return maps;
    return maps.filter((m) => m.regionLabel.toLowerCase().includes(q) || m.kind.includes(q));
  }, [maps, query]);

  const countries = filtered.filter((m) => m.kind === 'country');
  const oblasts = filtered.filter((m) => m.kind === 'oblast');
  const raions = filtered.filter((m) => m.kind === 'raion');

  function scrollTo(id: string) {
    document.getElementById(id)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-wrap items-center gap-2">
        <input
          type="search"
          placeholder="Пошук карти (область, район, країна)…"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          className="min-w-[240px] flex-1 rounded-md border border-border bg-surface px-3 py-2 text-sm"
          list="map-anchor-list"
        />
        <datalist id="map-anchor-list">
          {maps.map((m) => (
            <option key={m.anchorId} value={m.regionLabel} />
          ))}
        </datalist>
        {maps.length > 1 && (
          <select
            className="rounded-md border border-border bg-surface px-2 py-2 text-sm"
            defaultValue=""
            onChange={(e) => {
              if (e.target.value) scrollTo(e.target.value);
            }}
          >
            <option value="">Перейти до карти…</option>
            {maps.map((m) => (
              <option key={m.anchorId} value={m.anchorId}>
                {m.kind === 'country' ? 'Країна' : m.kind === 'oblast' ? 'Область' : 'Район'}:{' '}
                {m.regionLabel}
              </option>
            ))}
          </select>
        )}
      </div>

      {markers.length === 0 && (
        <p className="text-sm text-ink-muted">Немає подій з місцем і відомими координатами.</p>
      )}

      {countries.map((spec) => (
        <MapSection
          key={spec.anchorId}
          title={`Країна — ${spec.regionLabel}`}
          anchorId={spec.anchorId}
        >
          <AncestraMap
            mapKey={spec.anchorId}
            outline={spec.outline}
            markers={spec.markers}
            theme={theme}
            countryCode={spec.countryCode}
            height={420}
            onMarkerHover={(marker, x, y) => setHover(marker ? { marker, x, y } : null)}
          />
        </MapSection>
      ))}

      {oblasts.length > 0 && <h2 className="text-lg font-semibold text-ink">Області</h2>}
      {oblasts.map((spec) => (
        <MapSection key={spec.anchorId} title={spec.regionLabel} anchorId={spec.anchorId}>
          <AncestraMap
            mapKey={spec.anchorId}
            outline={spec.outline}
            markers={spec.markers}
            theme={theme}
            height={360}
            cameraMode="region"
            onMarkerHover={(marker, x, y) => setHover(marker ? { marker, x, y } : null)}
          />
        </MapSection>
      ))}

      {raions.length > 0 && <h2 className="text-lg font-semibold text-ink">Райони</h2>}
      {raions.map((spec) => (
        <MapSection key={spec.anchorId} title={spec.regionLabel} anchorId={spec.anchorId}>
          <AncestraMap
            mapKey={spec.anchorId}
            outline={spec.outline}
            markers={spec.markers}
            theme={theme}
            height={340}
            cameraMode="region"
            onMarkerHover={(marker, x, y) => setHover(marker ? { marker, x, y } : null)}
          />
        </MapSection>
      ))}

      <MapEventTooltip
        marker={hover?.marker ?? null}
        x={hover?.x ?? 0}
        y={hover?.y ?? 0}
        tree={tree}
      />
    </div>
  );
}

function MapSection({
  title,
  anchorId,
  children,
}: {
  title: string;
  anchorId: string;
  children: ReactNode;
}) {
  return (
    <section id={anchorId} className="scroll-mt-20">
      <h3 className="mb-2 text-sm font-medium text-ink-muted">{title}</h3>
      {children}
    </section>
  );
}
