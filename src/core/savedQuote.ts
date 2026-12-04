// Turns a property's quote draft into a frozen SavedQuote.

import { newId, quoteNumber, type Property, type SavedQuote } from './model';
import { installQuote } from './pricing';
import type { Settings } from './settings';

/** Copies line items and design, so later edits never change a sent quote. */
export function newSavedQuote(p: Property, s: Settings, note: string): SavedQuote {
  const choices = { ...p.quoteDraft! };
  return {
    id: newId(),
    number: quoteNumber(p),
    createdAt: new Date().toISOString(),
    choices,
    ...installQuote(choices, s),
    detail: 'zones',
    note,
    design: structuredClone({ areas: p.areas, pins: p.pins }),
  };
}
