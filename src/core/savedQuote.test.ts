import { describe, expect, it } from 'vitest';
import { quoteFootnote, RAIN_SENSOR_FOOTNOTE } from './estimate';
import { migrateProperty, newProperty, type Property } from './model';
import { installQuote } from './pricing';
import { newSavedQuote } from './savedQuote';
import { DEFAULT_SETTINGS } from './settings';

describe('newSavedQuote', () => {
  it('stays frozen when the draft, map or settings change later', () => {
    const p = newProperty({ lat: 28, lng: -81 });
    p.quoteDraft = { zones: 2, controller: 'basic', backflow: true, rainSensor: false, permit: false };
    p.pins.push({ id: 'pin', kind: 'valve', position: { lat: 28, lng: -81 }, note: 'before' });
    const settings = structuredClone(DEFAULT_SETTINGS);
    settings.pricingMode = 'perZone';

    const q = newSavedQuote(p, settings, 'hello');
    const frozen = structuredClone(q);
    p.quoteDraft.zones = 9;
    p.pins[0].note = 'after';
    settings.prices.perZone += 100;

    expect(q).toEqual(frozen);
    expect(q).toMatchObject({ detail: 'zones', note: 'hello', choices: { zones: 2 } });
    expect(q.design.pins[0].note).toBe('before');
  });

  it('freezes a cost-plus quote against catalog, rule and draft edits', () => {
    const p = newProperty({ lat: 28, lng: -81 });
    p.quoteDraft = {
      zones: 2, controller: 'basic', backflow: true, rainSensor: true, permit: true,
      qtyOverrides: { valve: 3 },
      customLines: [{ id: 'c', label: 'Sleeve', qty: 1, unitCost: 500, group: 'materials' }],
    };
    const settings = structuredClone(DEFAULT_SETTINGS);

    const q = newSavedQuote(p, settings, '');
    const frozen = structuredClone(q);
    settings.catalog.valve.options[0].cost = 99_00;
    settings.estimating.laborRate = 200_00;
    p.quoteDraft.qtyOverrides!.valve = 9;
    p.quoteDraft.customLines![0].unitCost = 1;

    expect(q).toEqual(frozen);
    expect(q.pricingMode).toBe('costPlus');
    expect(q.lineItems.map((i) => i.label)).toEqual(['Materials', 'Equipment', 'Labor', 'Permit']);
    expect(q.choices).toEqual({ zones: 2, controller: 'basic', backflow: true, rainSensor: true, permit: true });
    expect(quoteFootnote(q)).toBe(RAIN_SENSOR_FOOTNOTE);
    expect(newSavedQuote(p, settings, '').total).toBeGreaterThan(q.total);
  });

  it('produces the same flat-per-zone quote as before', () => {
    const p = newProperty({ lat: 28, lng: -81 });
    p.quoteDraft = { zones: 4, controller: 'smart', backflow: true, rainSensor: true, permit: true };
    const settings = { ...structuredClone(DEFAULT_SETTINGS), pricingMode: 'perZone' as const };

    const q = newSavedQuote(p, settings, '');

    expect(q).toMatchObject({ pricingMode: 'perZone', ...installQuote(p.quoteDraft, settings) });
    expect(q.costPlus).toBeUndefined();
    expect(quoteFootnote(q)).toBeUndefined();
  });

  it('marks quotes saved before cost-plus as flat per zone, otherwise unchanged', () => {
    const old = { number: '1', lineItems: [{ label: 'Zone', qty: 2, unitPrice: 5, total: 10 }], total: 10 };
    const stored = { schemaVersion: 3, quotes: [old], visits: [] } as unknown as Property;

    expect(migrateProperty(stored).quotes).toEqual([{ ...old, pricingMode: 'perZone', kind: 'install' }]);
  });
});
