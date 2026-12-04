import { describe, expect, it } from 'vitest';
import { parseBackup } from './backup';
import { migrateProperty, newProperty, SCHEMA_VERSION, type Pin, type Property, type RepairDraft } from './model';
import {
  addPinTask, clampReductions, draftTasks, orphanedPinTasks, priceTask, removePinTask, repairQuote, setDraftQty,
} from './repairs';
import { createQuote, newRepairQuote } from './savedQuote';
import { DEFAULT_SETTINGS, withDefaults, type Settings } from './settings';
import { visitFromQuote } from './visits';

const settings = (): Settings => structuredClone(DEFAULT_SETTINGS);
const template = (s: Settings, id: string) => s.repairTasks.find((t) => t.id === id)!;
const pin = (kind: Pin['kind'], tasks?: Pin['tasks']): Pin =>
  ({ id: crypto.randomUUID(), kind, position: { lat: 28, lng: -81 }, note: '', ...(tasks && { tasks }) });

describe('priceTask', () => {
  it('marks up the parts only and charges labor at the rate', () => {
    const s = settings();
    const one = priceTask(template(s, 'sprayHead'), s);
    expect(one.partsCost).toBe(8_50); // 6.00 body + 2.50 nozzle
    // 8.50 * 1.30 = 11.05, plus 0.25 h * $85 = 21.25 with no markup
    expect(one.price).toBe(11_05 + 21_25);
  });

  it('multiplies part quantities, and keeps whole cents', () => {
    const s = settings();
    const one = priceTask(template(s, 'lateral'), s);
    expect(one.partsCost).toBe(5 * 45 + 2 * 75);
    expect(one.price).toBe(Math.round(375 * 1.3) + 0.75 * 85_00);
    expect(Number.isInteger(one.price)).toBe(true);
  });

  it('uses the catalog default option unless the quote overrides it', () => {
    const s = settings();
    expect(priceTask(template(s, 'controller'), s).partsCost).toBe(150_00);
    expect(priceTask(template(s, 'controller'), s, { controller: 'smart' }).partsCost).toBe(320_00);
    s.catalog.controller.defaultOptionId = 'smart';
    expect(priceTask(template(s, 'controller'), s).partsCost).toBe(320_00);
  });
});

describe('repairQuote', () => {
  it('is the service call, without markup, plus task price times quantity', () => {
    const s = settings();
    const q = repairQuote([{ templateId: 'sprayHead', qty: 2 }, { templateId: 'valve', qty: 1 }], s);
    const valve = 39_00 + 85_00;
    expect(q.serviceCall).toBe(85_00);
    expect(q.total).toBe(85_00 + 2 * 32_30 + valve);
    expect(q.lineItems).toEqual([
      { label: 'Service call', qty: 1, unitPrice: 85_00, total: 85_00 },
      { label: 'Replace spray head ×2', qty: 1, unitPrice: 64_60, total: 64_60 },
      { label: 'Replace valve', qty: 1, unitPrice: valve, total: valve },
    ]);
    expect(q.partsCost).toBe(2 * 8_50 + 30_00);
    expect(q.laborHours).toBe(1.5);
    expect(q.workdays).toBe(0.5);
  });

  it('combines parts shared between tasks', () => {
    const q = repairQuote([{ templateId: 'sprayHead', qty: 2 }, { templateId: 'nozzle', qty: 3 }], settings());
    expect(q.parts.find((p) => p.partTypeId === 'sprayNozzle')).toMatchObject({ qty: 5, cost: 12_50 });
  });

  it('skips zero quantities and deleted templates', () => {
    const q = repairQuote([{ templateId: 'rotor', qty: 0 }, { templateId: 'gone', qty: 4 }], settings());
    expect(q.tasks).toEqual([]);
    expect(q.total).toBe(85_00);
  });
});

describe('pin tasks', () => {
  it('merges repeats and drops the field when the last task is removed', () => {
    const p = pin('problem');
    addPinTask(p, 'nozzle', 1);
    addPinTask(p, 'nozzle', 2);
    expect(p.tasks).toEqual([{ templateId: 'nozzle', qty: 3 }]);
    removePinTask(p, 'nozzle');
    expect('tasks' in p).toBe(false);
  });

  it('starts a repair draft from every problem pin, ignoring other pins', () => {
    const pins = [
      pin('problem', [{ templateId: 'sprayHead', qty: 1 }]),
      pin('problem', [{ templateId: 'sprayHead', qty: 2 }, { templateId: 'valve', qty: 1 }]),
      pin('other', [{ templateId: 'rotor', qty: 5 }]),
      pin('problem'),
    ];
    expect(draftTasks(pins, undefined, settings()).map((t) => [t.templateId, t.qty])).toEqual([
      ['sprayHead', 3], ['valve', 1],
    ]);
  });

  it('adds form tasks on top, and still follows pins added later', () => {
    const s = settings();
    const pins = [pin('problem', [{ templateId: 'valve', qty: 1 }])];
    const draft: RepairDraft = {};
    setDraftQty(draft, 'rotor', 2, 0);
    setDraftQty(draft, 'valve', 3, 1);
    pins.push(pin('problem', [{ templateId: 'valve', qty: 1 }]));
    expect(draftTasks(pins, draft, s).map((t) => [t.templateId, t.qty, t.fromPins])).toEqual([
      ['rotor', 2, 0], ['valve', 4, 2],
    ]);
  });

  it('keeps a pin task taken to zero listed, and forgets an added one', () => {
    const s = settings();
    const pins = [pin('problem', [{ templateId: 'valve', qty: 1 }])];
    const draft: RepairDraft = {};
    setDraftQty(draft, 'rotor', 1, 0);
    setDraftQty(draft, 'rotor', 0, 0);
    setDraftQty(draft, 'valve', 0, 1);
    expect(draftTasks(pins, draft, s)).toEqual([{ templateId: 'valve', name: 'Replace valve', fromPins: 1, qty: 0 }]);
    setDraftQty(draft, 'valve', 1, 1);
    expect(draft.adjustments).toEqual({});
  });

  it('drops a reduction with its pin task, so a task pinned later is quoted', () => {
    const s = settings();
    const first = pin('problem', [{ templateId: 'valve', qty: 1 }]);
    const second = pin('problem');
    const pins = [first, second];
    const draft: RepairDraft = {};
    setDraftQty(draft, 'valve', 0, 1);

    removePinTask(first, 'valve');
    clampReductions(pins, draft);
    addPinTask(second, 'valve', 1);

    expect(draft.adjustments).toEqual({});
    expect(draftTasks(pins, draft, s).map((t) => [t.templateId, t.qty])).toEqual([['valve', 1]]);
  });

  it('shrinks a reduction to what the pins still call for, and keeps added tasks', () => {
    const pins = [
      pin('problem', [{ templateId: 'valve', qty: 2 }]),
      pin('problem', [{ templateId: 'valve', qty: 1 }]),
    ];
    const draft: RepairDraft = {};
    setDraftQty(draft, 'valve', 0, 3);
    setDraftQty(draft, 'rotor', 2, 0);

    pins[0].kind = 'other'; // retyped: its tasks no longer count
    clampReductions(pins, draft);
    expect(draft.adjustments).toEqual({ valve: -1, rotor: 2 });

    clampReductions([], draft); // every pin deleted
    expect(draft.adjustments).toEqual({ rotor: 2 });
  });

  it('counts pin tasks whose template was deleted', () => {
    const s = settings();
    s.repairTasks = s.repairTasks.filter((t) => t.id !== 'valve');
    const pins = [pin('problem', [{ templateId: 'valve', qty: 1 }])];
    expect(draftTasks(pins, undefined, s)).toEqual([]);
    expect(orphanedPinTasks(pins, s)).toBe(1);
  });
});

describe('newRepairQuote', () => {
  function property(): Property {
    const p = newProperty({ lat: 28, lng: -81 });
    p.pins.push(pin('problem', [{ templateId: 'sprayHead', qty: 2 }]));
    return p;
  }

  it('is a full-detail repair quote from the pin tasks', () => {
    const q = newRepairQuote(property(), settings(), 'by the driveway');
    expect(q).toMatchObject({ kind: 'repair', detail: 'full', note: 'by the driveway', total: 85_00 + 64_60 });
    expect(q.pricingMode).toBeUndefined();
  });

  it('shows the customer task names and prices, never parts or costs', () => {
    const q = newRepairQuote(property(), settings(), '');
    expect(q.lineItems.map((i) => i.label)).toEqual(['Service call', 'Replace spray head ×2']);
  });

  it('stays frozen when catalog costs, templates, pins or the draft change', () => {
    const p = property();
    const s = settings();
    const q = newRepairQuote(p, s, '');
    const frozen = structuredClone(q);

    s.catalog.sprayBody.options[0].cost = 20_00;
    template(s, 'sprayHead').name = 'Renamed';
    s.prices.serviceCall = 100_00;
    p.pins[0].tasks![0].qty = 9;
    const again = newRepairQuote(p, s, '');
    p.repairDraft = { adjustments: { valve: 1 } };

    expect(q).toEqual(frozen);
    expect(again.total).toBeGreaterThan(q.total);
    expect(again.lineItems[1].label).toBe('Renamed ×9');
  });
});

describe('createQuote', () => {
  const draft = (): RepairDraft => ({
    adjustments: { sprayHead: -1, rotor: 1 },
    optionOverrides: { controller: 'smart' },
  });
  function property(): Property {
    const p = newProperty({ lat: 28, lng: -81 });
    p.pins.push(pin('problem', [{ templateId: 'sprayHead', qty: 1 }]));
    p.repairDraft = draft();
    return p;
  }

  it('clears the repair draft, so the next one starts from the pins alone', () => {
    const p = property();
    const s = settings();
    const q = createQuote(p, 'repair', s, '');

    expect(p.quotes).toEqual([q]);
    expect(q.lineItems.map((i) => i.label)).toEqual(['Service call', 'Replace rotor']);
    expect(p.repairDraft).toBeUndefined();
    expect(createQuote(p, 'repair', s, '').lineItems.map((i) => i.label)).toEqual(['Service call', 'Replace spray head']);
    expect(q.lineItems.map((i) => i.label)).toEqual(['Service call', 'Replace rotor']);
  });

  it('keeps both forms when the quote is an install', () => {
    const p = property();
    p.quoteDraft = { zones: 2, controller: 'basic', backflow: true, rainSensor: false, permit: false };
    const quoteDraft = structuredClone(p.quoteDraft);

    expect(createQuote(p, 'install', settings(), '').kind).toBe('install');
    expect(p.quoteDraft).toEqual(quoteDraft);
    expect(p.repairDraft).toEqual(draft());
  });
});

describe('visitFromQuote', () => {
  it('logs a linked visit of the quote kind, dated today', () => {
    for (const kind of ['install', 'repair'] as const) {
      const v = visitFromQuote({ id: 'q1', number: '2026-1204-1', kind }, new Date(2026, 11, 4, 23, 0));
      expect(v).toMatchObject({ date: '2026-12-04', type: kind, notes: 'Quote #2026-1204-1', quoteId: 'q1' });
    }
  });
});

describe('migration', () => {
  const oldPin = { id: 'a', kind: 'problem', position: { lat: 28, lng: -81 }, note: '' };
  const oldQuote = { id: 'q', pricingMode: 'costPlus', lineItems: [], total: 0 };
  const stored = {
    id: 'old', updatedAt: '2026-01-01T00:00:00.000Z', schemaVersion: 4,
    pins: [oldPin], areas: [], quotes: [oldQuote], visits: [],
  };

  it('marks old quotes as installs and leaves pin tasks undefined', () => {
    const p = migrateProperty(structuredClone(stored) as unknown as Property);
    expect(p.schemaVersion).toBe(SCHEMA_VERSION);
    expect(p.quotes).toEqual([{ ...oldQuote, kind: 'install' }]);
    expect(p.pins).toEqual([oldPin]);
    expect(p.pins[0].tasks).toBeUndefined();
  });

  it('keeps repair quotes marked as repairs', () => {
    const p = newProperty({ lat: 28, lng: -81 });
    p.quotes.push(newRepairQuote(p, settings(), ''));
    expect(migrateProperty(p).quotes[0].kind).toBe('repair');
  });

  it('tolerates the old flat repair prices and adds the default tasks', () => {
    const saved = { prices: { serviceCall: 95_00, headReplacement: 35_00, valveRebuild: 120_00 } };
    const s = withDefaults(saved as unknown as Partial<Settings>);
    expect(s.prices.serviceCall).toBe(95_00);
    expect(s.repairTasks).toEqual(DEFAULT_SETTINGS.repairTasks);
    const backup = JSON.stringify({ app: 'irrigation-planner', schemaVersion: 4, settings: saved, properties: [stored] });
    expect(parseBackup(backup).properties[0].quotes[0].kind).toBe('install');
  });

  it('keeps his edited task list, even an emptied one', () => {
    expect(withDefaults({ repairTasks: [] }).repairTasks).toEqual([]);
    const mine = [{ id: 'x', name: 'Mine', parts: [], laborHours: 1 }];
    expect(withDefaults({ repairTasks: mine }).repairTasks).toEqual(mine);
  });
});
