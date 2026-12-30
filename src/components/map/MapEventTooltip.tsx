import { personDisplayName } from '@/lib/treeOps';
import type { MapMarker } from '@/lib/places/mapEvents';
import type { TreeState } from '@/types';

type Props = {
  marker: MapMarker | null;
  x: number;
  y: number;
  tree: TreeState;
};

export function MapEventTooltip({ marker, x, y, tree }: Props) {
  if (!marker) return null;
  return (
    <div
      className="pointer-events-none fixed z-[200] max-w-sm rounded-md border border-border bg-surface px-3 py-2 text-sm shadow-lg"
      style={{ left: x + 12, top: y + 12 }}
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