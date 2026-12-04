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
