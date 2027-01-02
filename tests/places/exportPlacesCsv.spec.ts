import { describe, expect, it } from 'vitest';
import { placesToCsv, type PlaceExportRow } from '@/lib/places/exportPlacesCsv';

describe('placesToCsv', () => {
  it('escapes quotes and emits header', () => {
    const rows: PlaceExportRow[] = [
      { place: 'м. Київ', lat: '50.45', lng: '30.52', source: 'cache' },
      { place: 'Unknown "place"', lat: '', lng: '', source: '' },
    ];
    const csv = placesToCsv(rows);
    expect(csv).toContain('place,lat,lng,source');
    expect(csv).toContain('Unknown ""place""');
    expect(csv.split('\n')).toHaveLength(3);
  });
});
