let configured = false;

type MaplibreModule = typeof import('maplibre-gl');

/** Vite bundles the worker; without this MapLibre shows a blank canvas in preview/production. */
export async function ensureMaplibreWorker(): Promise<MaplibreModule> {
  const maplibregl = await import('maplibre-gl');
  if (!configured) {
    const { default: workerUrl } = await import('maplibre-gl/dist/maplibre-gl-worker.mjs?url');
    (maplibregl as MaplibreModule & { setWorkerUrl(url: string): void }).setWorkerUrl(workerUrl);
    configured = true;
  }
  return maplibregl;
}
