import { useMapMarkers } from '@/hooks/useMapMarkers';
import { useTheme } from '@/hooks/useTheme';
import { MapPlacesStack } from '@/components/map/MapPlacesStack';
import { parseMapTheme } from '@/lib/mapTheme';
import type { PersonId } from '@/types';
import { useTreeStore } from '@/store/treeStore';

type Props = { personId: PersonId };

export function PersonPlacesSection({ personId }: Props) {
  const tree = useTreeStore((s) => s.tree);
  const [appTheme] = useTheme();
  const mapTheme = parseMapTheme(appTheme);
  const { markers, loading } = useMapMarkers(tree, personId);

  if (loading) return null;
  if (markers.length === 0) return null;

  return (
    <div className="border-t border-border pt-4 mt-4">
      <h2 className="mb-3 text-sm font-semibold uppercase tracking-wide text-ink-muted">Places</h2>
      <MapPlacesStack markers={markers} tree={tree} theme={mapTheme} />
    </div>
  );
}
