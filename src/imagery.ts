// Satellite imagery source, shared by the live map and the quote image.
// With an ArcGIS Location Platform key the keyed endpoint is used; without
// one, the keyless endpoint (fine for a demo).

export const IMAGERY_URL = 'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}';
export const IMAGERY_KEYED_URL = 'https://ibasemaps-api.arcgis.com/arcgis/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}';
export const IMAGERY_MAX_NATIVE_ZOOM = 19;
export const IMAGERY_ATTRIBUTION = 'Imagery © Esri, Maxar, Earthstar Geographics';

/** Tile URL template for the given key (blank key = keyless endpoint). */
export function imageryUrl(apiKey: string): string {
  const key = apiKey.trim();
  return key ? `${IMAGERY_KEYED_URL}?token=${encodeURIComponent(key)}` : IMAGERY_URL;
}

export function tileUrl(z: number, x: number, y: number, apiKey = ''): string {
  return imageryUrl(apiKey).replace('{z}', String(z)).replace('{x}', String(x)).replace('{y}', String(y));
}

/** Tile errors with no successful keyed tile before we suspect the key. */
export const KEY_ERROR_THRESHOLD = 3;

/**
 * Decide what to do after keyed tile results. A bad key shows up as tile errors
 * with no successes, but so does being offline, so a keyless probe confirms the
 * network is up before the key is blamed.
 *   keep:     nothing to do (tiles are loading, or too few errors yet)
 *   check:    run the network probe, then decide again with `networkUp`
 *   fallback: the network is up and the keyed endpoint never worked: use keyless
 */
export function imageryFallbackDecision(s: {
  loads: number;
  errors: number;
  networkUp?: boolean;
}): 'keep' | 'check' | 'fallback' {
  if (s.loads > 0 || s.errors < KEY_ERROR_THRESHOLD) return 'keep';
  if (s.networkUp === undefined) return 'check';
  return s.networkUp ? 'fallback' : 'keep';
}

/** One keyless tile request; any response (even opaque) means the network is up. */
export async function networkReachable(timeoutMs = 8000): Promise<boolean> {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    await fetch(tileUrl(0, 0, 0), { mode: 'no-cors', cache: 'no-store', signal: ctrl.signal });
    return true;
  } catch {
    return false;
  } finally {
    clearTimeout(timer);
  }
}
