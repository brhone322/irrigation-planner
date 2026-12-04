// Cost-plus estimate: traced areas + pins -> parts list, labor hours and
// grouped prices. Pure. Money is whole cents; lengths are feet.

import type { Catalog, PartGroup, PartTypeId, PartUnit } from './catalog';
import { PART_TYPE_IDS, partOption } from './catalog';
import { distanceFt, polygonAreaSqft, polygonPerimeterFt, type LatLng } from './geo';
import type { Area, CustomLine, Pin, PinKind, QuoteDraft, SavedQuote } from './model';
import { formatMoney, workdaysFor, type LineItem } from './pricing';
import type { Settings } from './settings';
import { suggestZones } from './zones';

export const RAIN_SENSOR_FOOTNOTE = 'Rain shutoff device required by Florida law (F.S. 373.62).';

export interface EstimateLine {
  partTypeId: PartTypeId;
  optionId: string;
  name: string;
  qty: number;
  unit: PartUnit;
  unitCost: number; // cents
  cost: number; // cents
  /** He typed the quantity; it no longer follows the map. */
  edited: boolean;
  group: PartGroup;
}

export interface EstimateNote {
  text: string;
  warning: boolean;
}

export interface Estimate {
  lines: EstimateLine[];
  customLines: (CustomLine & { cost: number })[];
  notes: EstimateNote[];
  trenchFt: number;
  /** His cost for every part, before markup. */
  partsCost: number;
  materialsPrice: number;
  equipmentPrice: number;
  laborHours: number;
  laborPrice: number;
  permitPrice: number;
  total: number;
  workdays: number;
}

export interface EstimateSite {
  areas: readonly Area[];
  pins: readonly Pin[];
  availableGpm?: number;
}

/** Round up to a whole unit, ignoring floating-point dust. */
const roundUp = (n: number) => Math.max(0, Math.ceil(n - 1e-6));

/**
 * Heads on a grid with spacing `s` over an area (Pick's theorem), so edge rows
 * count and narrow strips get more heads than area alone would suggest.
 */
export function headCount(areaSqft: number, perimeterFt: number, spacingFt: number): number {
  if (areaSqft <= 0) return 0;
  const s = Math.max(1, spacingFt);
  return roundUp(areaSqft / (s * s) + perimeterFt / (2 * s) + 1);
}

/** Feet from the first `from` pin to the closest valve-box pin, if both exist. */
function runToValveBox(pins: readonly Pin[], from: PinKind): number | undefined {
  const start: LatLng | undefined = pins.find((p) => p.kind === from)?.position;
  const boxes = pins.filter((p) => p.kind === 'valve');
  if (!start || boxes.length === 0) return undefined;
  return Math.min(...boxes.map((b) => distanceFt(start, b.position)));
}

/** Zone numbers he assigned to drip areas, or the suggestion if any is unnumbered. */
function dripZones(site: EstimateSite, s: Settings): number {
  const drip = site.areas.filter((a) => a.headType === 'drip');
  if (drip.length > 0 && drip.every((a) => a.zone !== undefined)) return new Set(drip.map((a) => a.zone)).size;
  const sized = drip.map((a) => ({ headType: a.headType, sqft: polygonAreaSqft(a.ring) }));
  return suggestZones(sized, s.zoneRules, site.availableGpm).byHeadType.drip.zones;
}

/** The cheapest wire with enough conductors; the largest if none is big enough. */
function pickWire(catalog: Catalog, needed: number): string {
  const options = catalog.wire.options;
  const fits = options.filter((o) => (o.conductors ?? 0) >= needed);
  if (fits.length) return fits.reduce((a, b) => (b.cost < a.cost ? b : a)).id;
  return options.reduce((a, b) => ((b.conductors ?? 0) > (a.conductors ?? 0) ? b : a)).id;
}

/** The catalog option this quote uses for a part type (wire auto-sizing aside). */
export function chosenOptionId(id: PartTypeId, draft: QuoteDraft, catalog: Catalog): string {
  // A draft that says "smart" (e.g. from flat-per-zone mode) means the smart controller.
  const smart = id === 'controller' && draft.controller === 'smart' ? 'smart' : undefined;
  return partOption(catalog[id], draft.optionOverrides?.[id] ?? smart).id;
}

export function estimateQuote(site: EstimateSite, draft: QuoteDraft, s: Settings): Estimate {
  const r = s.estimating;
  const catalog = s.catalog;
  const notes: EstimateNote[] = [];
  const zones = draft.zones;

  const heads = { spray: 0, rotor: 0 };
  let dripSqft = 0;
  for (const a of site.areas) {
    const sqft = polygonAreaSqft(a.ring);
    if (a.headType === 'drip') {
      dripSqft += sqft;
      continue;
    }
    const spacing = a.headType === 'spray' ? r.sprayHeadSpacingFt : r.rotorHeadSpacingFt;
    heads[a.headType] += headCount(sqft, polygonPerimeterFt(a.ring), spacing);
  }
  const allHeads = heads.spray + heads.rotor;

  // Mainline and wire only run when there are valves to feed.
  const run = (from: PinKind, factor: number, fallbackFt: number, what: string, pinName: string): number => {
    if (zones <= 0) return 0;
    const ft = runToValveBox(site.pins, from);
    if (ft !== undefined) return roundUp(ft * factor);
    notes.push({ text: `${what}: assumed ${fallbackFt} ft (add ${pinName} and valve box pins to measure).`, warning: false });
    return roundUp(fallbackFt);
  };
  const mainlineFt = run('waterSource', r.mainlineFactor, r.mainlineFallbackFt, 'Mainline', 'water source');
  const wireFt = run('controller', r.wireFactor, r.wireFallbackFt, 'Wire', 'controller');

  const estimated: Record<PartTypeId, number> = {
    sprayBody: heads.spray,
    sprayNozzle: heads.spray,
    rotor: heads.rotor,
    swingJoint: allHeads,
    fitting: roundUp(allHeads * r.fittingsPerHead),
    lateralPipe: roundUp(heads.spray * r.sprayHeadSpacingFt + heads.rotor * r.rotorHeadSpacingFt),
    mainlinePipe: mainlineFt,
    valve: zones,
    valveBox: roundUp(zones / Math.max(1, r.valvesPerBox)),
    wire: wireFt,
    dripTubing: roundUp(dripSqft * r.dripTubingFtPerSqft),
    dripKit: dripZones(site, s),
    glueKit: 1,
    controller: draft.controller === 'none' ? 0 : 1,
    rainSensor: draft.rainSensor ? 1 : 0,
    backflow: draft.backflow ? 1 : 0,
  };

  const conductorsNeeded = zones + 1 + r.spareConductors;
  const lines: EstimateLine[] = [];
  for (const id of PART_TYPE_IDS) {
    const part = catalog[id];
    // Unchecking equipment removes it, even if its quantity was edited.
    if (part.group === 'equipment' && estimated[id] === 0) continue;
    const override = draft.qtyOverrides?.[id];
    const qty = override ?? estimated[id];
    if (qty === 0 && override === undefined) continue;
    const autoWire = id === 'wire' && !part.options.some((o) => o.id === draft.optionOverrides?.wire);
    const option = partOption(part, autoWire ? pickWire(catalog, conductorsNeeded) : chosenOptionId(id, draft, catalog));
    if (id === 'wire' && (option.conductors ?? 0) < conductorsNeeded) {
      notes.push({ text: `${option.name} wire is too small: ${zones} zones need ${conductorsNeeded} conductors.`, warning: true });
    }
    lines.push({
      partTypeId: id, optionId: option.id, name: option.name, qty, unit: part.unit,
      unitCost: option.cost, cost: Math.round(qty * option.cost), edited: override !== undefined, group: part.group,
    });
  }

  const customLines = (draft.customLines ?? []).map((c) => ({ ...c, cost: Math.round(c.qty * c.unitCost) }));
  const groupCost = (group: PartGroup) =>
    [...lines, ...customLines].filter((l) => l.group === group).reduce((sum, l) => sum + l.cost, 0);
  const materialsCost = groupCost('materials');
  const equipmentCost = groupCost('equipment');
  const marked = (cost: number) => Math.round((cost * (100 + r.markupPercent)) / 100);

  // Labor follows what will actually be installed, edited quantities included.
  const qtyOf = (id: PartTypeId) => lines.find((l) => l.partTypeId === id)?.qty ?? 0;
  const trenchFt = qtyOf('lateralPipe') + qtyOf('mainlinePipe');
  const rawHours = (qtyOf('sprayBody') + qtyOf('rotor')) * r.hoursPerHead
    + (trenchFt / 100) * r.hoursPer100FtTrench
    + qtyOf('valve') * r.hoursPerValve
    + r.setupHours;
  const laborHours = Math.round(rawHours * 100) / 100;

  const materialsPrice = marked(materialsCost);
  const equipmentPrice = marked(equipmentCost);
  const laborPrice = Math.round(laborHours * r.laborRate);
  const permitPrice = draft.permit ? s.prices.permit : 0;

  return {
    lines,
    customLines,
    notes,
    trenchFt,
    partsCost: materialsCost + equipmentCost,
    materialsPrice,
    equipmentPrice,
    laborHours,
    laborPrice,
    permitPrice,
    total: materialsPrice + equipmentPrice + laborPrice + permitPrice,
    workdays: workdaysFor(laborHours, s.labor),
  };
}

/** What the customer sees: group totals only, no parts, quantities or costs. */
export function customerLines(e: Estimate): LineItem[] {
  const groups: [string, number][] = [
    ['Materials', e.materialsPrice],
    ['Equipment', e.equipmentPrice],
    ['Labor', e.laborPrice],
    ['Permit', e.permitPrice],
  ];
  return groups.filter(([, cents]) => cents > 0).map(([label, cents]) => ({ label, qty: 1, unitPrice: cents, total: cents }));
}

/** Footnote for a saved quote. Flat-per-zone quotes already say it on the line. */
export function quoteFootnote(q: SavedQuote): string | undefined {
  const included = q.costPlus?.estimate.lines.some((l) => l.partTypeId === 'rainSensor' && l.qty > 0);
  return included ? RAIN_SENSOR_FOOTNOTE : undefined;
}

/** His shopping list as plain text. */
export function partsListText(e: Estimate, customer: string, address: string): string {
  const who = [customer, address].filter(Boolean).join(', ');
  const row = (qty: number, unit: PartUnit, name: string) => `${qty}${unit === 'ft' ? ' ft' : ''} × ${name}`;
  return [
    who ? `Parts — ${who}` : 'Parts',
    ...e.lines.filter((l) => l.qty > 0).map((l) => row(l.qty, l.unit, l.name)),
    ...e.customLines.filter((c) => c.qty > 0).map((c) => row(c.qty, 'each', c.label)),
    `Est. parts cost: ${formatMoney(e.partsCost)}`,
  ].join('\n');
}
