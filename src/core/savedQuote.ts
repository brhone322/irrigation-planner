// Turns a property's install or repair draft into a frozen SavedQuote.

import { customerLines, estimateQuote } from './estimate';
import { newId, quoteNumber, type Property, type QuoteKind, type SavedQuote } from './model';
import { installQuote } from './pricing';
import { draftTasks, repairQuote } from './repairs';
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
    kind: 'install',
    choices: { zones, controller, backflow, rainSensor, permit },
    ...priced(p, s),
    detail: 'zones',
    note,
    design: structuredClone({ areas: p.areas, pins: p.pins }),
  };
}

/** The problem pins' tasks plus his changes in the repair form, priced and frozen. */
export function newRepairQuote(p: Property, s: Settings, note: string): SavedQuote {
  const quote = repairQuote(draftTasks(p.pins, p.repairDraft, s), s, p.repairDraft?.optionOverrides);
  const { lineItems, total, laborHours, workdays } = quote;
  return {
    id: newId(),
    number: quoteNumber(p),
    createdAt: new Date().toISOString(),
    kind: 'repair',
    repair: structuredClone({ quote, rules: s.estimating, labor: s.labor }),
    lineItems: structuredClone(lineItems),
    total,
    laborHours,
    workdays,
    detail: 'full', // the problem spots are the point
    note,
    design: structuredClone({ areas: p.areas, pins: p.pins }),
  };
}

/**
 * Create a quote and keep it on the property. A repair is a one-off job, so its
 * draft is cleared; the install form stays as he left it.
 */
export function createQuote(p: Property, kind: QuoteKind, s: Settings, note: string): SavedQuote {
  const quote = kind === 'repair' ? newRepairQuote(p, s, note) : newSavedQuote(p, s, note);
  p.quotes.push(quote);
  if (kind === 'repair') delete p.repairDraft;
  return quote;
}
