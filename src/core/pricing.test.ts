import { describe, expect, it } from 'vitest';
import { DEFAULT_SETTINGS, withDefaults } from './settings';
import { formatMoney, installQuote, repairQuote } from './pricing';

describe('installQuote', () => {
  it('prices zones plus selected add-ons', () => {
    const q = installQuote(
      { zones: 6, controller: 'smart', backflow: true, rainSensor: true, permit: true },
      DEFAULT_SETTINGS,
    );
    // 6*650 + 450 + 450 + 125 + 150 = 5075
    expect(q.total).toBe(5075_00);
    expect(q.lineItems.map((i) => i.label)).toHaveLength(5);
  });

  it('estimates labor for a solo installer in half-day steps', () => {
    const q = installQuote(
      { zones: 6, controller: 'none', backflow: false, rainSensor: false, permit: false },
      DEFAULT_SETTINGS,
    );
    expect(q.laborHours).toBe(21); // 6 * 3.5
    expect(q.workdays).toBe(3); // 21h / 1 person / 8h = 2.625 -> 3
  });

  it('divides labor across a bigger crew', () => {
    const s = withDefaults({ labor: { hoursPerZone: 3.5, crewSize: 2, hoursPerDay: 8 } });
    const q = installQuote({ zones: 6, controller: 'none', backflow: false, rainSensor: false, permit: false }, s);
    expect(q.workdays).toBe(1.5); // 21/2/8 = 1.3125 -> 1.5
  });

  it('omits the zone line when there are no zones', () => {
    const q = installQuote({ zones: 0, controller: 'basic', backflow: false, rainSensor: false, permit: false }, DEFAULT_SETTINGS);
    expect(q.lineItems).toHaveLength(1);
    expect(q.total).toBe(250_00);
  });
});

describe('repairQuote', () => {
  it('always includes the service call', () => {
    const q = repairQuote({ headReplacements: 3, valveRebuilds: 1 }, DEFAULT_SETTINGS);
    expect(q.total).toBe(85_00 + 3 * 35_00 + 120_00);
  });
});

describe('withDefaults', () => {
  it('fills fields missing from older saved settings', () => {
    const s = withDefaults({ businessName: 'Acme' });
    expect(s.businessName).toBe('Acme');
    expect(s.prices.perZone).toBe(DEFAULT_SETTINGS.prices.perZone);
  });
});

describe('formatMoney', () => {
  it('formats cents as dollars', () => {
    expect(formatMoney(5075_00)).toBe('$5,075.00');
  });
});
