import { MAP_DETAIL_DEFAULT_MAX_POINTS_IN_RADIUS } from '@/lib/places/density';
import { personDisplayName } from '@/lib/treeOps';
import type { MapMarker } from '@/lib/places/mapEvents';
import type { TreeState } from '@/types';

/** Above this event count at one marker, tooltip follows the point; otherwise fixed under the header. */
const TOOLTIP_AT_POINT_MIN_EVENTS = MAP_DETAIL_DEFAULT_MAX_POINTS_IN_RADIUS + 1;

type Props = {
  marker: MapMarker | null;
  x: number;
  y: number;
  tree: TreeState;
};

export function MapEventTooltip({ marker, x, y, tree }: Props) {
  if (!marker) return null;
  const atPoint = marker.events.length >= TOOLTIP_AT_POINT_MIN_EVENTS;
  return (
    <div
      className="pointer-events-none fixed z-[200] max-w-sm rounded-md border border-border bg-surface px-3 py-2 text-sm shadow-lg"
      style={
        atPoint
          ? { left: x + 12, top: y + 12 }
          : {
              left: '50%',
              top: '5.25rem',
              transform: 'translateX(-50%)',
              width: 'min(24rem, calc(100vw - 2rem))',
            }
      }
    >
      <ul className="space-y-1.5">
        {marker.events.map((ev) => (
          <li key={ev.eventId}>
            <div className="font-medium text-ink">
              {ev.typeLabel}
              {ev.date ? ` · ${ev.date}` : ''}
            </div>
            <div className="text-xs text-ink-muted">{ev.place}</div>
            <div className="text-xs text-ink-muted">
              {ev.personIds.map((id) => personDisplayName(tree.persons[id])).join(', ')}
            </div>
          </li>
        ))}
      </ul>
    </div>
  );
}
