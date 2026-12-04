import { describe, expect, it } from 'vitest';
import { polygonAreaSqft } from './geo';

describe('polygonAreaSqft', () => {
  it('matches a flat-earth estimate for a small square near Tampa', () => {
    const lat = 28, lng = -82.5, d = 0.0005;
    const ring = [
      { lat, lng },
      { lat, lng: lng + d },
      { lat: lat + d, lng: lng + d },
      { lat: lat + d, lng },
    ];
    const mPerDeg = (6378137 * Math.PI) / 180;
    const expectedSqm = (d * mPerDeg) * (d * mPerDeg * Math.cos(((lat + d / 2) * Math.PI) / 180));
    const expectedSqft = expectedSqm * 10.7639104;
    expect(polygonAreaSqft(ring)).toBeCloseTo(expectedSqft, -1); // within ~5 sq ft
  });

  it('does not depend on winding direction', () => {
    const ring = [
      { lat: 28, lng: -82.5 },
      { lat: 28, lng: -82.4995 },
      { lat: 28.0005, lng: -82.4995 },
    ];
    expect(polygonAreaSqft(ring)).toBeCloseTo(polygonAreaSqft([...ring].reverse()), 6);
  });

  it('returns 0 for fewer than 3 points', () => {
    expect(polygonAreaSqft([{ lat: 0, lng: 0 }, { lat: 1, lng: 1 }])).toBe(0);
  });
});
