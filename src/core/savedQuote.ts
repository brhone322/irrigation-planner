// Turns a property's quote draft into a frozen SavedQuote.

import { customerLines, estimateQuote } from './estimate';
import { newId, quoteNumber, type Property, type SavedQuote } from './model';
import { installQuote } from './pricing';
import type { Settings } from './settings';

type Priced = Pick<SavedQuote, 'pricingMode' | 'costPlus' | 'lineItems' | 'total' | 'laborHours' | 'workdays'>;

function priced(p: Property, s: Settings): Priced {
  const draft = p.quoteDraft!;
  if (s.pricingMode === 'perZone') return { pricingMode: 'perZone', ...installQuote(draft, s) };
  const estimate = estimateQuote(p, draft, s);
  return {
    pricingMode: 'costPlus',
    costPlus: structuredClone({ estimate, rules: s.estimating, labor: s.labor }),
    lineItems: customerLines(estimate),
    total: estimate.total,
    laborHours: estimate.laborHours,
    workdays: estimate.workdays,
  };
}

/** Copies line items and design, so later edits never change a sent quote. */
export function newSavedQuote(p: Property, s: Settings, note: string): SavedQuote {
  const { zones, controller, backflow, rainSensor, permit } = p.quoteDraft!;
  return {
    id: newId(),
    number: quoteNumber(p),
    createdAt: new Date().toISOString(),
    choices: { zones, controller, backflow, rainSensor, permit },
    ...priced(p, s),
    detail: 'zones',
    note,
    design: structuredClone({ areas: p.areas, pins: p.pins }),
  };
}
