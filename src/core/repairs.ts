// Repair quotes: task templates priced from the parts catalog and labor rate,
// so repair prices follow his catalog. Pure. Money is whole cents.

import { partOption, type PartTypeId, type PartUnit } from './catalog';
import type { Pin, RepairDraft, RepairTask } from './model';
import { workdaysFor, type LineItem, type Quote } from './pricing';
import type { Settings } from './settings';

export interface RepairTaskTemplate {
  id: string;
  name: string;
  parts: { partTypeId: PartTypeId; qty: number }[];
  laborHours: number;
}

const task = (id: string, name: string, laborHours: number, ...parts: [PartTypeId, number][]): RepairTaskTemplate =>
  ({ id, name, laborHours, parts: parts.map(([partTypeId, qty]) => ({ partTypeId, qty })) });

/** PLACEHOLDERS, edited on the Repair tasks page. */
export const DEFAULT_REPAIR_TASKS: RepairTaskTemplate[] = [
  task('sprayHead', 'Replace spray head', 0.25, ['sprayBody', 1], ['sprayNozzle', 1]),
  task('nozzle', 'Replace nozzle', 0.1, ['sprayNozzle', 1]),
  task('rotor', 'Replace rotor', 0.4, ['rotor', 1]),
  task('valve', 'Replace valve', 1, ['valve', 1]),
  task('lateral', 'Fix broken lateral', 0.75, ['lateralPipe', 5], ['fitting', 2]),
  task('rainSensor', 'Replace rain sensor', 0.5, ['rainSensor', 1]),
  task('controller', 'Replace controller', 1, ['controller', 1]),
  task('wireFault', 'Locate and repair wire fault', 1.5, ['wire', 25]),
];

export interface RepairPart {
  partTypeId: PartTypeId;
  optionId: string;
  name: string;
  unit: PartUnit;
  qty: number;
  unitCost: number; // cents
  cost: number; // cents
}

type OptionOverrides = RepairDraft['optionOverrides'];

/** One of a task: parts at his cost plus markup, and labor at his rate. */
export function priceTask(
  t: RepairTaskTemplate,
  s: Settings,
  overrides?: OptionOverrides,
): { parts: RepairPart[]; partsCost: number; price: number } {
  const parts = t.parts.map(({ partTypeId, qty }) => {
    const type = s.catalog[partTypeId];
    const option = partOption(type, overrides?.[partTypeId]);
    return {
      partTypeId, optionId: option.id, name: option.name, unit: type.unit, qty,
      unitCost: option.cost, cost: Math.round(qty * option.cost),
    };
  });
  const partsCost = parts.reduce((sum, p) => sum + p.cost, 0);
  const { markupPercent, laborRate } = s.estimating;
  const price = Math.round((partsCost * (100 + markupPercent)) / 100) + Math.round(t.laborHours * laborRate);
  return { parts, partsCost, price };
}

export interface RepairLine {
  templateId: string;
  name: string;
  qty: number;
  unitPrice: number; // cents
  total: number; // cents
}

export interface RepairQuote extends Quote {
  /** The priced tasks, without the service call. */
  tasks: RepairLine[];
  /** Every part the tasks use, combined by part type. */
  parts: RepairPart[];
  /** His cost for those parts, before markup. */
  partsCost: number;
  serviceCall: number; // cents
}

/**
 * Service-call fee (no markup) plus one line per task. `lineItems` is what the
 * customer sees: task names and prices, never parts or costs.
 */
export function repairQuote(tasks: readonly RepairTask[], s: Settings, overrides?: OptionOverrides): RepairQuote {
  const lines: RepairLine[] = [];
  const parts = new Map<PartTypeId, RepairPart>();
  let partsCost = 0;
  let hours = 0;
  for (const { templateId, qty } of tasks) {
    const t = s.repairTasks.find((x) => x.id === templateId);
    if (!t || !(qty > 0)) continue;
    const one = priceTask(t, s, overrides);
    lines.push({ templateId, name: t.name, qty, unitPrice: one.price, total: one.price * qty });
    partsCost += one.partsCost * qty;
    hours += t.laborHours * qty;
    for (const p of one.parts) {
      const sum = parts.get(p.partTypeId);
      if (sum) {
        sum.qty += p.qty * qty;
        sum.cost += p.cost * qty;
      } else {
        parts.set(p.partTypeId, { ...p, qty: p.qty * qty, cost: p.cost * qty });
      }
    }
  }

  const serviceCall = s.prices.serviceCall;
  // One priced line each, so the quote reads "Replace spray head ×2 — $64.60".
  const customer = (label: string, cents: number): LineItem => ({ label, qty: 1, unitPrice: cents, total: cents });
  const lineItems = [
    customer('Service call', serviceCall),
    ...lines.map((l) => customer(l.qty > 1 ? `${l.name} ×${l.qty}` : l.name, l.total)),
  ];
  const laborHours = Math.round(hours * 100) / 100;
  return {
    tasks: lines,
    parts: [...parts.values()],
    partsCost,
    serviceCall,
    lineItems,
    total: lineItems.reduce((sum, i) => sum + i.total, 0),
    laborHours,
    workdays: workdaysFor(laborHours, s.labor),
  };
}

/** Add to a pin's tasks; the same task twice becomes one entry. */
export function addPinTask(pin: Pin, templateId: string, qty: number): void {
  const tasks = (pin.tasks ??= []);
  const existing = tasks.find((t) => t.templateId === templateId);
  if (existing) existing.qty += qty;
  else tasks.push({ templateId, qty });
}

export function removePinTask(pin: Pin, templateId: string): void {
  const left = (pin.tasks ?? []).filter((t) => t.templateId !== templateId);
  if (left.length) pin.tasks = left;
  else delete pin.tasks;
}

export interface DraftTask {
  templateId: string;
  name: string;
  /** How many the problem pins call for. */
  fromPins: number;
  /** How many go on the quote: the pins' count plus his changes in the form. */
  qty: number;
}

/** How many of each task the problem pins call for, by template id. */
function pinTaskCounts(pins: readonly Pin[]): Map<string, number> {
  const counts = new Map<string, number>();
  for (const pin of pins) {
    if (pin.kind !== 'problem') continue;
    for (const t of pin.tasks ?? []) counts.set(t.templateId, (counts.get(t.templateId) ?? 0) + t.qty);
  }
  return counts;
}

/**
 * The repair draft's task list, in template order: every task on a problem pin,
 * plus what he added in the form. A pin task taken down to 0 stays listed so it
 * can be put back. Tasks whose template was deleted are left out.
 */
export function draftTasks(pins: readonly Pin[], draft: RepairDraft | undefined, s: Settings): DraftTask[] {
  const fromPins = pinTaskCounts(pins);
  return s.repairTasks
    .map(({ id, name }) => {
      const pinned = fromPins.get(id) ?? 0;
      return { templateId: id, name, fromPins: pinned, qty: Math.max(0, pinned + (draft?.adjustments?.[id] ?? 0)) };
    })
    .filter((t) => t.fromPins > 0 || t.qty > 0);
}

/** Record a quantity he chose, as a difference from the pins' count. */
export function setDraftQty(draft: RepairDraft, templateId: string, qty: number, fromPins: number): void {
  const adjustments = (draft.adjustments ??= {});
  const change = Math.max(0, qty) - fromPins;
  if (change === 0) delete adjustments[templateId];
  else adjustments[templateId] = change;
}

/**
 * Call when pin tasks go away (task removed, pin deleted or retyped). A
 * reduction can't exceed what the pins still call for, or the excess would
 * silently cancel tasks pinned later.
 */
export function clampReductions(pins: readonly Pin[], draft: RepairDraft | undefined): void {
  const adjustments = draft?.adjustments;
  if (!adjustments) return;
  const fromPins = pinTaskCounts(pins);
  for (const [templateId, change] of Object.entries(adjustments)) {
    const clamped = Math.max(change, -(fromPins.get(templateId) ?? 0));
    if (clamped === 0) delete adjustments[templateId];
    else adjustments[templateId] = clamped;
  }
}

/** Problem-pin tasks that can't be priced because their template was deleted. */
export function orphanedPinTasks(pins: readonly Pin[], s: Settings): number {
  const known = new Set(s.repairTasks.map((t) => t.id));
  return pins
    .filter((p) => p.kind === 'problem')
    .flatMap((p) => p.tasks ?? [])
    .filter((t) => !known.has(t.templateId)).length;
}
