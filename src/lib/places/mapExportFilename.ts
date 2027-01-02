import type { DetailMapSpec } from '@/lib/places/resolveDetailMaps';

/** Stable PNG basename for a detail map (no person prefix). */
export function mapExportBasename(spec: DetailMapSpec): string {
  const slug = spec.regionLabel
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9\u0400-\u04ff]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 56);
  const safeSlug = slug || spec.regionId.toLowerCase().replace(/[^a-z0-9]+/g, '-');
  return `${spec.kind}-${safeSlug}.png`;
}

export type MapExportManifestEntry = {
  file: string;
  anchorId: string;
  kind: DetailMapSpec['kind'];
  regionLabel: string;
  regionId: string;
  countryCode: string;
  markerCount: number;
};

export type MapExportManifest = {
  version: 1;
  gedcom: string;
  exportedAt: string;
  theme: 'light' | 'dark';
  transparent: boolean;
  scale: number;
  persons: {
    gedcomXref: string;
    displayName: string;
    personId: string;
    maps: MapExportManifestEntry[];
  }[];
};
