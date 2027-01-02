import { getPlaceCoordsMany } from '@/db/places';
import { collectPlaceEvents } from '@/lib/places/mapEvents';
import { downloadFile } from '@/lib/download';
import type { TreeState } from '@/types';

export type PlaceExportRow = {
  place: string;
  lat: string;
  lng: string;
  source: 'gedcom' | 'cache' | '';
};

export async function collectPlaceExportRows(tree: TreeState): Promise<PlaceExportRow[]> {
  const rows = collectPlaceEvents(tree);
  const places = [...new Set(rows.map((r) => r.placeLabel))].sort((a, b) =>
    a.localeCompare(b, 'uk')
  );
  const fromDb = await getPlaceCoordsMany(places);

  const gedCoords = new Map<string, { lat: number; lng: number }>();
  for (const row of rows) {
    const ev = row.event;
    if (ev.lat != null && ev.lng != null && !gedCoords.has(row.placeLabel)) {
      gedCoords.set(row.placeLabel, { lat: ev.lat, lng: ev.lng });
    }
  }

  return places.map((place) => {
    const ged = gedCoords.get(place);
    if (ged) {
      return {
        place,
        lat: String(ged.lat),
        lng: String(ged.lng),
        source: 'gedcom' as const,
      };
    }
    const cached = fromDb.get(place);
    if (cached) {
      return {
        place,
        lat: String(cached.lat),
        lng: String(cached.lng),
        source: 'cache' as const,
      };
    }
    return { place, lat: '', lng: '', source: '' };
  });
}

function csvEscape(value: string): string {
  if (/[",\n\r]/.test(value)) return `"${value.replace(/"/g, '""')}"`;
  return value;
}

export function placesToCsv(rows: PlaceExportRow[]): string {
  const header = 'place,lat,lng,source';
  const lines = rows.map((r) =>
    [csvEscape(r.place), csvEscape(r.lat), csvEscape(r.lng), csvEscape(r.source)].join(',')
  );
  return [header, ...lines].join('\n');
}

export async function downloadPlacesCsv(
  tree: TreeState,
  filename = 'ancestra-places.csv'
): Promise<number> {
  const rows = await collectPlaceExportRows(tree);
  downloadFile(filename, 'text/csv;charset=utf-8', placesToCsv(rows));
  return rows.length;
}
