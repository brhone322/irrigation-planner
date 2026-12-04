import { describe, expect, it } from 'vitest';
import { fitView, polygonCentroid, project, toImage } from './mercator';

describe('project', () => {
  it('puts lat/lng 0,0 at the center of the world', () => {
    expect(project({ lat: 0, lng: 0 }, 0)).toEqual({ x: 128, y: 128 });
  });

  it('matches the standard tile scheme', () => {
    // Tampa (27.95, -82.46) at z19 lies in tile x=141052, y=218577 (OSM/Esri slippy-map math)
    const p = project({ lat: 27.95, lng: -82.46 }, 19);
    expect(Math.floor(p.x / 256)).toBe(Math.floor(((-82.46 + 180) / 360) * 2 ** 19));
    const latRad = (27.95 * Math.PI) / 180;
    const tileY = Math.floor(((1 - Math.log(Math.tan(latRad) + 1 / Math.cos(latRad)) / Math.PI) / 2) * 2 ** 19);
    expect(Math.floor(p.y / 256)).toBe(tileY);
  });
});

describe('fitView', () => {
  const yard = [
    { lat: 27.9, lng: -82.4 },
    { lat: 27.9004, lng: -82.3995 },
  ];

  it('fits every point inside the image with padding', () => {
    const v = fitView(yard, 1200, 800);
    for (const ll of yard) {
      const p = toImage(ll, v);
      expect(p.x).toBeGreaterThanOrEqual(0.12 * 1200 - 1);
      expect(p.x).toBeLessThanOrEqual(0.88 * 1200 + 1);
      expect(p.y).toBeGreaterThanOrEqual(0.12 * 800 - 1);
      expect(p.y).toBeLessThanOrEqual(0.88 * 800 + 1);
    }
  });

  it('zooms until the design touches the padding on one side', () => {
    const v = fitView(yard, 1200, 800);
    const a = toImage(yard[0], v);
    const b = toImage(yard[1], v);
    const fillX = Math.abs(a.x - b.x) / (1200 * 0.76);
    const fillY = Math.abs(a.y - b.y) / (800 * 0.76);
    expect(Math.max(fillX, fillY)).toBeCloseTo(1, 6);
  });

  it('caps the zoom for a single point', () => {
    expect(fitView([yard[0]], 1200, 800, 20).zoom).toBe(20);
  });
});

describe('polygonCentroid', () => {
  it('finds the middle of a square', () => {
    expect(polygonCentroid([{ x: 0, y: 0 }, { x: 10, y: 0 }, { x: 10, y: 10 }, { x: 0, y: 10 }])).toEqual({ x: 5, y: 5 });
  });
});
