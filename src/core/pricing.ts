// Quote math. Pure functions: settings + choices in, line items out.
// Money is whole cents throughout; format only at display time.

import type { Settings } from './settings';

export interface LineItem {
  label: string;
  qty: number;
  unitPrice: number; // cents
  total: number; // cents
}

export interface Quote {
  lineItems: LineItem[];
  total: number; // cents
  laborHours: number;
  /** Workdays for the configured crew, rounded up to the nearest half day. */
  workdays: number;
}

export type ControllerChoice = 'none' | 'basic' | 'smart';

export interface InstallChoices {
  zones: number;
  controller: ControllerChoice;
  backflow: boolean;
  rainSensor: boolean;
  permit: boolean;
}

function item(label: string, qty: number, unitPrice: number): LineItem {
  return { label, qty, unitPrice, total: qty * unitPrice };
}

export function workdaysFor(laborHours: number, labor: Settings['labor']): number {
  const raw = laborHours / Math.max(1, labor.crewSize) / Math.max(1, labor.hoursPerDay);
  return Math.ceil(raw * 2) / 2;
}

export function installQuote(choices: InstallChoices, s: Settings): Quote {
  const p = s.prices;
  const items: LineItem[] = [];
  if (choices.zones > 0) items.push(item('Irrigation zone (heads, pipe, valve, labor)', choices.zones, p.perZone));
  if (choices.controller === 'basic') items.push(item('Controller (basic)', 1, p.controllerBasic));
  if (choices.controller === 'smart') items.push(item('Controller (Wi-Fi smart)', 1, p.controllerSmart));
  if (choices.backflow) items.push(item('Backflow preventer', 1, p.backflow));
  if (choices.rainSensor) items.push(item('Rain sensor (required by FL law)', 1, p.rainSensor));
  if (choices.permit) items.push(item('Permit', 1, p.permit));

  const laborHours = choices.zones * s.labor.hoursPerZone;
  return {
    lineItems: items,
    total: items.reduce((sum, i) => sum + i.total, 0),
    laborHours,
    workdays: workdaysFor(laborHours, s.labor),
  };
}

export interface RepairChoices {
  headReplacements: number;
  valveRebuilds: number;
}

/** Repair quotes: service-call fee plus price-list items. Labor time not estimated yet. */
export function repairQuote(choices: RepairChoices, s: Settings): Omit<Quote, 'laborHours' | 'workdays'> {
  const p = s.prices;
  const items: LineItem[] = [item('Service call', 1, p.serviceCall)];
  if (choices.headReplacements > 0) items.push(item('Head replacement', choices.headReplacements, p.headReplacement));
  if (choices.valveRebuilds > 0) items.push(item('Valve rebuild', choices.valveRebuilds, p.valveRebuild));
  return { lineItems: items, total: items.reduce((sum, i) => sum + i.total, 0) };
}

export function formatMoney(cents: number): string {
  return (cents / 100).toLocaleString('en-US', { style: 'currency', currency: 'USD' });
}
