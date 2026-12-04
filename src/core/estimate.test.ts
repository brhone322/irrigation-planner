import { describe, expect, it } from 'vitest';
import { removeOption, mergeCatalog } from './catalog';
import { customerLines, estimateQuote, headCount, partsListText, type Estimate, type EstimateSite } from './estimate';
import type { LatLng } from './geo';
import type { Area, Pin, PinKind, QuoteDraft } from './model';
import { DEFAULT_SETTINGS, withDefaults, type HeadType, type Settings } from './settings';

const ORIGIN = { lat: 28, lng: -82.5 };
const FT_PER_DEG = ((6378137 * Math.PI) / 180) * 3.28084;

/** A point `east` and `north` feet from the origin. */
function at(east: number, north = 0): LatLng {
  return {
    lat: ORIGIN.lat + north / FT_PER_DEG,
    lng: ORIGIN.lng + east / (FT_PER_DEG * Math.cos((ORIGIN.lat * Math.PI) / 180)),
  };
}

function square(headType: HeadType, side: number, zone?: number): Area {
  return {
    id: `${headType}-${side}`, ring: [at(0), at(side), at(side, side), at(0, side)],
    surface: headType === 'drip' ? 'bed' : 'turf', headType, note: '', zone,
  };
}

const pin = (kind: PinKind, east: number): Pin => ({ id: `${kind}-${east}`, kind, position: at(east), note: '' });

const PINS = [pin('valve', 0), pin('valve', -300), pin('waterSource', 101), pin('controller', 51)];

const draft = (extra: Partial<QuoteDraft> = {}): QuoteDraft =>
  ({ zones: 6, controller: 'basic', backflow: true, rainSensor: true, permit: true, ...extra });

const settings = (): Settings => withDefaults(structuredClone(DEFAULT_SETTINGS));

const yard: EstimateSite = { areas: [square('spray', 65), square('rotor', 75), square('drip', 41)], pins: PINS };

const line = (e: Estimate, id: string) => e.lines.find((l) => l.partTypeId === id);
const qty = (e: Estimate, id: string) => line(e, id)?.qty ?? 0;

describe('headCount', () => {
  it('counts a 24 x 24 ft square at 12 ft spacing as 9 heads', () => {
    expect(headCount(24 * 24, 4 * 24, 12)).toBe(9);
  });

  it('gives a narrow strip more heads than the same area as a square', () => {
    expect(headCount(576, 2 * (96 + 6), 12)).toBeGreaterThan(headCount(576, 96, 12));
  });

  it('is 0 for an empty area', () => {
    expect(headCount(0, 0, 12)).toBe(0);
  });
});

describe('estimate quantities', () => {
  const e = estimateQuote(yard, draft(), settings());

  it('counts heads and head parts per head type', () => {
    expect(qty(e, 'sprayBody')).toBe(42);
    expect(qty(e, 'sprayNozzle')).toBe(42);
    expect(qty(e, 'rotor')).toBe(10);
    expect(qty(e, 'swingJoint')).toBe(52);
    expect(qty(e, 'fitting')).toBe(104);
    expect(qty(e, 'lateralPipe')).toBe(42 * 12 + 10 * 35);
  });

  it('measures mainline and wire to the nearest valve box', () => {
    expect(qty(e, 'mainlinePipe')).toBe(132); // 101 ft x 1.3, rounded up
    expect(qty(e, 'wire')).toBe(62); // 51 ft x 1.2, rounded up
    expect(e.notes).toEqual([]);
  });

  it('counts valves, boxes, drip parts, glue and equipment', () => {
    expect(qty(e, 'valve')).toBe(6);
    expect(qty(e, 'valveBox')).toBe(2);
    expect(qty(estimateQuote(yard, draft({ zones: 7 }), settings()), 'valveBox')).toBe(3);
    expect(qty(e, 'dripTubing')).toBe(1261); // 1681 sq ft x 0.75
    expect(qty(e, 'dripKit')).toBe(3); // 1681 sq ft / 800 per zone
    expect(qty(e, 'glueKit')).toBe(1);
    expect(['controller', 'rainSensor', 'backflow'].map((id) => qty(e, id))).toEqual([1, 1, 1]);
  });

  it('uses assigned zone numbers for drip kits', () => {
    const site = { areas: [square('drip', 41, 4), square('drip', 20, 4)], pins: [] };
    expect(qty(estimateQuote(site, draft(), settings()), 'dripKit')).toBe(1);
  });

  it('leaves out equipment that is not chosen', () => {
    const none = estimateQuote(yard, draft({ controller: 'none', backflow: false, rainSensor: false }), settings());
    expect(none.lines.filter((l) => l.group === 'equipment')).toEqual([]);
    expect(none.equipmentPrice).toBe(0);
  });

  it('computes trench feet and labor hours without drip or wire', () => {
    expect(e.trenchFt).toBe(854 + 132);
    // 52 x 0.25 + 986 / 100 x 0.5 + 6 x 1 + 2
    expect(e.laborHours).toBe(25.93);
    expect(e.laborPrice).toBe(Math.round(25.93 * 85_00));
    expect(e.workdays).toBe(3.5);
  });

  it('falls back and says so when a pin is missing', () => {
    const f = estimateQuote({ areas: yard.areas, pins: [pin('waterSource', 101)] }, draft(), settings());
    expect(qty(f, 'mainlinePipe')).toBe(50);
    expect(qty(f, 'wire')).toBe(50);
    expect(f.notes.map((n) => n.text.split(':')[0])).toEqual(['Mainline', 'Wire']);
    expect(f.notes.every((n) => !n.warning)).toBe(true);
  });
});

describe('wire sizing', () => {
  const wire = (zones: number, extra: Partial<QuoteDraft> = {}) => {
    const e = estimateQuote(yard, draft({ zones, ...extra }), settings());
    return { name: line(e, 'wire')!.name, warnings: e.notes.filter((n) => n.warning) };
  };

  it('picks the cheapest wire with zones + common + spare conductors', () => {
    expect(wire(3)).toEqual({ name: '18/5', warnings: [] });
    expect(wire(4).name).toBe('18/7');
    expect(wire(6).name).toBe('18/9');
    expect(wire(11).name).toBe('18/13');
  });

  it('uses the largest and warns when there are too many zones', () => {
    const w = wire(14);
    expect(w.name).toBe('18/13');
    expect(w.warnings[0].text).toContain('14 zones need 16 conductors');
  });

  it('respects a picked wire, warning if it is too small', () => {
    const w = wire(6, { optionOverrides: { wire: '18-5' } });
    expect(w.name).toBe('18/5');
    expect(w.warnings).toHaveLength(1);
  });
});

describe('pricing', () => {
  const bare: EstimateSite = { areas: [], pins: [] };
  const nothing = { zones: 0, controller: 'none', backflow: false, rainSensor: false } as const;

  it('marks up each parts group, not the permit, and rounds to whole cents once', () => {
    const e = estimateQuote(bare, draft({
      ...nothing,
      customLines: [
        { id: 'a', label: 'Sleeve', qty: 2.5, unitCost: 45, group: 'materials' },
        { id: 'b', label: 'Pump relay', qty: 1, unitCost: 1001, group: 'equipment' },
      ],
    }), settings());
    expect(e.customLines[0].cost).toBe(113); // 112.5
    expect(e.partsCost).toBe(1800 + 113 + 1001); // glue kit + custom lines
    expect(e.materialsPrice).toBe(2487); // (1800 + 113) x 1.3 = 2486.9
    expect(e.equipmentPrice).toBe(1301); // 1001 x 1.3 = 1301.3
    expect(e.laborPrice).toBe(170_00); // 2 setup hours
    expect(e.permitPrice).toBe(150_00);
    expect(e.total).toBe(2487 + 1301 + 170_00 + 150_00);
    expect(Number.isInteger(e.total)).toBe(true);
    expect(e.workdays).toBe(0.5);
  });

  it('gives the customer group totals only', () => {
    const e = estimateQuote(yard, draft(), settings());
    const lines = customerLines(e);
    expect(lines.map((l) => l.label)).toEqual(['Materials', 'Equipment', 'Labor', 'Permit']);
    expect(lines.reduce((sum, l) => sum + l.total, 0)).toBe(e.total);
    // (150 + 35 + 200) x 1.3
    expect(e.equipmentPrice).toBe(500_50);
    expect(customerLines(estimateQuote(yard, draft({ permit: false }), settings())).map((l) => l.label))
      .not.toContain('Permit');
  });

  it('prices a typical yard between $600 and $1,300 per zone', () => {
    const site = {
      areas: [square('spray', Math.sqrt(4000)), square('rotor', Math.sqrt(6000))],
      pins: [pin('waterSource', 40), pin('valve', 0), pin('controller', 40)],
    };
    const perZone = estimateQuote(site, draft(), settings()).total / 6;
    expect(perZone).toBeGreaterThan(600_00);
    expect(perZone).toBeLessThan(1300_00);
    expect(Math.abs(perZone - 790_00)).toBeLessThan(50_00);
  });
});

describe('overrides', () => {
  it('keeps an edited quantity through a map edit until it is reset', () => {
    const s = settings();
    const d = draft({ qtyOverrides: { sprayBody: 50 } });
    const before = estimateQuote(yard, d, s);
    expect(line(before, 'sprayBody')).toMatchObject({ qty: 50, edited: true });

    const edited = { ...yard, areas: [square('spray', 90), ...yard.areas.slice(1)] };
    const after = estimateQuote(edited, d, s);
    expect(qty(after, 'sprayBody')).toBe(50);
    expect(qty(after, 'sprayNozzle')).toBeGreaterThan(qty(before, 'sprayNozzle'));
    expect(line(after, 'sprayNozzle')!.edited).toBe(false);

    delete d.qtyOverrides!.sprayBody;
    const reset = estimateQuote(edited, d, s);
    expect(line(reset, 'sprayBody')).toMatchObject({ qty: qty(reset, 'sprayNozzle'), edited: false });
  });

  it('keeps a line edited to 0 so it can be reset', () => {
    const e = estimateQuote(yard, draft({ qtyOverrides: { glueKit: 0 } }), settings());
    expect(line(e, 'glueKit')).toMatchObject({ qty: 0, cost: 0, edited: true });
  });

  it('uses picked options, the catalog default otherwise', () => {
    const s = settings();
    s.catalog.backflow.defaultOptionId = 'rpz';
    expect(line(estimateQuote(yard, draft(), s), 'backflow')!.unitCost).toBe(780_00);
    const e = estimateQuote(yard, draft({ optionOverrides: { backflow: 'pvb', valveBox: 'gone' } }), s);
    expect(line(e, 'backflow')!.optionId).toBe('pvb');
    expect(line(e, 'valveBox')!.optionId).toBe('round10');
    expect(line(estimateQuote(yard, draft({ controller: 'smart' }), s), 'controller')!.optionId).toBe('smart');
  });
});

describe('partsListText', () => {
  it('lists quantities, units, names and the parts cost', () => {
    const e = estimateQuote(yard, draft(), settings());
    const text = partsListText(e, 'Pat Doe', '1 Palm St');
    const rows = text.split('\n');
    expect(rows[0]).toBe('Parts — Pat Doe, 1 Palm St');
    expect(rows).toContain('42 × 4" pop-up spray body');
    expect(rows).toContain('854 ft × 3/4" PVC Class 200');
    expect(rows.at(-1)).toMatch(/^Est\. parts cost: \$[\d,]+\.\d\d$/);
  });
});

describe('catalog', () => {
  it('never removes the last option and moves the default', () => {
    const c = mergeCatalog(undefined);
    expect(removeOption(c.controller, 'basic')).toBe(true);
    expect(c.controller.defaultOptionId).toBe('smart');
    expect(removeOption(c.controller, 'smart')).toBe(false);
    expect(c.controller.options).toHaveLength(1);
  });

  it('keeps his saved options and fills in missing types', () => {
    const mine = { ...mergeCatalog(undefined).valve, options: [{ id: 'x', name: 'Mine', cost: 1 }], defaultOptionId: 'x' };
    const c = mergeCatalog({ valve: mine });
    expect(c.valve.options).toEqual(mine.options);
    expect(c.rotor.options[0].cost).toBe(14_00);
  });
});
