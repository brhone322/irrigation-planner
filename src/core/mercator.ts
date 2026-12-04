// Web Mercator math (the projection map tiles use), so we can draw the
// design onto our own canvas without Leaflet. Pixel coordinates are "world
// pixels": at zoom z the whole world is 256 * 2^z pixels wide.

import type { LatLng } from './geo';

export const TILE_SIZE = 256;

export interface Point {
  x: number;
  y: number;
}

export function project(ll: LatLng, zoom: number): Point {
  const scale = TILE_SIZE * 2 ** zoom;
  const sin = Math.sin((ll.lat * Math.PI) / 180);
  return {
    x: ((ll.lng + 180) / 360) * scale,
    y: (0.5 - Math.log((1 + sin) / (1 - sin)) / (4 * Math.PI)) * scale,
  };
}

export interface View {
  zoom: number;
  /** World-pixel coordinate of the image's top-left corner. */
  origin: Point;
  width: number;
  height: number;
}

/**
 * Pick the zoom (≤ maxZoom, fractional so the design fills the frame) at
 * which all points, plus a padding fraction on each side, fit in
 * width×height, centered.
 */
export function fitView(points: readonly LatLng[], width: number, height: number, maxZoom = 21, padding = 0.12): View {
  if (points.length === 0) throw new Error('fitView needs at least one point');
  const p0 = points.map((p) => project(p, 0));
  const minX = Math.min(...p0.map((p) => p.x));
  const maxX = Math.max(...p0.map((p) => p.x));
  const minY = Math.min(...p0.map((p) => p.y));
  const maxY = Math.max(...p0.map((p) => p.y));
  const usableW = width * (1 - 2 * padding);
  const usableH = height * (1 - 2 * padding);
  const spanX = Math.max(maxX - minX, 1e-9);
  const spanY = Math.max(maxY - minY, 1e-9);
  const zoom = Math.max(0, Math.min(maxZoom, Math.log2(Math.min(usableW / spanX, usableH / spanY))));
  const s = 2 ** zoom;
  const cx = ((minX + maxX) / 2) * s;
  const cy = ((minY + maxY) / 2) * s;
  return { zoom, origin: { x: cx - width / 2, y: cy - height / 2 }, width, height };
}

/** Where a lat/lng lands on the image described by `view`. */
export function toImage(ll: LatLng, view: View): Point {
  const p = project(ll, view.zoom);
  return { x: p.x - view.origin.x, y: p.y - view.origin.y };
}

/** Area-weighted centroid of a polygon in image pixels (for labels). */
export function polygonCentroid(pts: readonly Point[]): Point {
  let a = 0, cx = 0, cy = 0;
  for (let i = 0; i < pts.length; i++) {
    const p = pts[i], q = pts[(i + 1) % pts.length];
    const cross = p.x * q.y - q.x * p.y;
    a += cross;
    cx += (p.x + q.x) * cross;
    cy += (p.y + q.y) * cross;
  }
  if (Math.abs(a) < 1e-9) {
    return { x: pts.reduce((s, p) => s + p.x, 0) / pts.length, y: pts.reduce((s, p) => s + p.y, 0) / pts.length };
  }
  return { x: cx / (3 * a), y: cy / (3 * a) };
}
