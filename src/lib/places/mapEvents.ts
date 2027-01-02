import { eventTypeLabel } from '@/lib/familyEvents';
import { normalizePlaceKey } from '@/lib/places/normalizePlaceKey';
import type { FamilyEvent, PersonId, TreeState } from '@/types';

export type PlaceEventRow = {
  event: FamilyEvent;
  placeLabel: string;
  personIds: PersonId[];
};

export function collectPlaceEvents(tree: TreeState, personId?: PersonId): PlaceEventRow[] {
  const rows: PlaceEventRow[] = [];
  for (const event of tree.events) {
    const place = event.place?.trim();
    if (!place) continue;
    if (personId && !event.personIds.includes(personId)) continue;
    rows.push({
      event,
      placeLabel: normalizePlaceKey(place),
      personIds: event.personIds,
    });
  }
  return rows;
}

export type MapMarkerEvent = {
  eventId: string;
  type: string;
  typeLabel: string;
  date?: string;
  place: string;
  personIds: PersonId[];
};

export type MapMarker = {
  lng: number;
  lat: number;
  events: MapMarkerEvent[];
};

export function groupMarkersByCoords(
  rows: PlaceEventRow[],
  coords: Map<string, { lat: number; lng: number }>
): MapMarker[] {
  const byKey = new Map<string, MapMarker>();
  for (const row of rows) {
    const c = coords.get(row.placeLabel);
    if (!c) continue;
    const key = `${c.lng.toFixed(6)},${c.lat.toFixed(6)}`;
    let m = byKey.get(key);
    if (!m) {
      m = { lng: c.lng, lat: c.lat, events: [] };
      byKey.set(key, m);
    }
    m.events.push({
      eventId: row.event.id,
      type: row.event.type,
      typeLabel: eventTypeLabel(row.event),
      date: row.event.date,
      place: row.placeLabel,
      personIds: row.personIds,
    });
  }
  return [...byKey.values()];
}
