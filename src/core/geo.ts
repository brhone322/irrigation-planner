// Geometry helpers with no map-library dependency, so they are easy to test.

export interface LatLng {
  lat: number;
  lng: number;
}

const EARTH_RADIUS_M = 6378137;
const SQFT_PER_SQM = 10.7639104;
const FT_PER_M = 3.28084;

/** Great-circle (haversine) distance in feet. */
export function distanceFt(a: LatLng, b: LatLng): number {
  const rad = Math.PI / 180;
  const h = Math.sin(((b.lat - a.lat) * rad) / 2) ** 2
    + Math.cos(a.lat * rad) * Math.cos(b.lat * rad) * Math.sin(((b.lng - a.lng) * rad) / 2) ** 2;
  return 2 * EARTH_RADIUS_M * Math.asin(Math.sqrt(h)) * FT_PER_M;
}

/** Length of the closed outline of a polygon in feet. */
export function polygonPerimeterFt(ring: readonly LatLng[]): number {
  if (ring.length < 3) return 0;
  return ring.reduce((sum, p, i) => sum + distanceFt(p, ring[(i + 1) % ring.length]), 0);
}

/**
 * Area of a polygon on the earth's surface in square feet.
 * Uses the spherical-excess approximation (same formula Leaflet.draw and
 * Google Maps use); error is negligible at yard scale.
 */
export function polygonAreaSqft(ring: readonly LatLng[]): number {
  if (ring.length < 3) return 0;
  const rad = Math.PI / 180;
  let sum = 0;
  for (let i = 0; i < ring.length; i++) {
    const p1 = ring[i];
    const p2 = ring[(i + 1) % ring.length];
    sum += (p2.lng - p1.lng) * rad * (2 + Math.sin(p1.lat * rad) + Math.sin(p2.lat * rad));
  }
  const sqm = Math.abs((sum * EARTH_RADIUS_M * EARTH_RADIUS_M) / 2);
  return sqm * SQFT_PER_SQM;
}
