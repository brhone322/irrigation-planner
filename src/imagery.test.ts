import { describe, expect, it } from 'vitest';
import { IMAGERY_KEYED_URL, IMAGERY_URL, imageryFallbackDecision, imageryUrl, tileUrl } from './imagery';

describe('imagery URLs', () => {
  it('blank key uses the keyless endpoint, as before', () => {
    expect(imageryUrl('')).toBe(IMAGERY_URL);
    expect(imageryUrl('   ')).toBe(IMAGERY_URL);
    expect(tileUrl(18, 1, 2)).toBe('https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/18/2/1');
  });

  it('a key switches to the keyed endpoint with ?token=', () => {
    expect(imageryUrl('abc123')).toBe(`${IMAGERY_KEYED_URL}?token=abc123`);
    expect(tileUrl(18, 1, 2, 'abc123')).toBe(
      'https://ibasemaps-api.arcgis.com/arcgis/rest/services/World_Imagery/MapServer/tile/18/2/1?token=abc123',
    );
  });

  it('trims and encodes the key', () => {
    expect(imageryUrl('  a b&c  ')).toBe(`${IMAGERY_KEYED_URL}?token=a%20b%26c`);
  });
});

describe('imagery fallback decision', () => {
  it('keeps the keyed layer while tiles are loading or errors are few', () => {
    expect(imageryFallbackDecision({ loads: 0, errors: 0 })).toBe('keep');
    expect(imageryFallbackDecision({ loads: 0, errors: 2, networkUp: true })).toBe('keep');
  });

  it('never blames the key once any keyed tile has loaded', () => {
    expect(imageryFallbackDecision({ loads: 1, errors: 50, networkUp: true })).toBe('keep');
  });

  it('checks the network before blaming the key', () => {
    expect(imageryFallbackDecision({ loads: 0, errors: 3 })).toBe('check');
  });

  it('a network outage (offline or weak signal) keeps the keyed layer', () => {
    expect(imageryFallbackDecision({ loads: 0, errors: 3, networkUp: false })).toBe('keep');
  });

  it('a bad key with the network up falls back to keyless', () => {
    expect(imageryFallbackDecision({ loads: 0, errors: 3, networkUp: true })).toBe('fallback');
  });
});
