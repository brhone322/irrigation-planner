// Satellite imagery source, shared by the live map and the quote image.

export const IMAGERY_URL = 'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}';
export const IMAGERY_MAX_NATIVE_ZOOM = 19;
export const IMAGERY_ATTRIBUTION = 'Imagery © Esri, Maxar, Earthstar Geographics';

export function tileUrl(z: number, x: number, y: number): string {
  return IMAGERY_URL.replace('{z}', String(z)).replace('{x}', String(x)).replace('{y}', String(y));
}
