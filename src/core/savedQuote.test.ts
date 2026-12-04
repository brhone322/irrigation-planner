import { describe, expect, it } from 'vitest';
import { newProperty } from './model';
import { newSavedQuote } from './savedQuote';
import { DEFAULT_SETTINGS } from './settings';

describe('newSavedQuote', () => {
  it('stays frozen when the draft, map or settings change later', () => {
    const p = newProperty({ lat: 28, lng: -81 });
    p.quoteDraft = { zones: 2, controller: 'basic', backflow: true, rainSensor: false, permit: false };
    p.pins.push({ id: 'pin', kind: 'valve', position: { lat: 28, lng: -81 }, note: 'before' });
    const settings = structuredClone(DEFAULT_SETTINGS);

    const q = newSavedQuote(p, settings, 'hello');
    const frozen = structuredClone(q);
    p.quoteDraft.zones = 9;
    p.pins[0].note = 'after';
    settings.prices.perZone += 100;

    expect(q).toEqual(frozen);
    expect(q).toMatchObject({ detail: 'zones', note: 'hello', choices: { zones: 2 } });
    expect(q.design.pins[0].note).toBe('before');
  });
});
