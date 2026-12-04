// Parts catalog: the part types a cost-plus estimate uses, each with his logged
// options and one default. Costs are HIS cost in whole cents, per unit.
// These are PLACEHOLDERS, edited on the Parts catalog page.

export const PART_TYPE_IDS = [
  'sprayBody', 'sprayNozzle', 'rotor', 'swingJoint', 'fitting',
  'lateralPipe', 'mainlinePipe', 'valve', 'valveBox', 'wire',
  'dripTubing', 'dripKit', 'glueKit',
  'controller', 'rainSensor', 'backflow',
] as const;

export type PartTypeId = (typeof PART_TYPE_IDS)[number];
export type PartUnit = 'each' | 'ft';
export type PartGroup = 'materials' | 'equipment';

export interface PartOption {
  id: string;
  name: string;
  /** Cents per unit. */
  cost: number;
  /** Wire only. */
  conductors?: number;
}

export interface PartType {
  id: PartTypeId;
  label: string;
  unit: PartUnit;
  group: PartGroup;
  options: PartOption[];
  defaultOptionId: string;
}

export type Catalog = Record<PartTypeId, PartType>;

const opt = (id: string, name: string, cost: number, conductors?: number): PartOption =>
  conductors === undefined ? { id, name, cost } : { id, name, cost, conductors };

/** The first option is the default. */
const type = (id: PartTypeId, label: string, unit: PartUnit, group: PartGroup, ...options: PartOption[]): PartType =>
  ({ id, label, unit, group, options, defaultOptionId: options[0].id });

const TYPES: PartType[] = [
  type('sprayBody', 'Spray body', 'each', 'materials', opt('popup4', '4" pop-up spray body', 6_00)),
  type('sprayNozzle', 'Spray nozzle', 'each', 'materials', opt('nozzle', 'Spray nozzle', 2_50)),
  type('rotor', 'Rotor', 'each', 'materials', opt('rotor', 'Rotor (PGP / 5004 class)', 14_00)),
  type('swingJoint', 'Swing joint', 'each', 'materials', opt('swing', 'Swing joint (1 ft funny pipe + 2 barbed elbows)', 2_00)),
  type('fitting', 'Fitting', 'each', 'materials', opt('teeElbow', 'PVC tee / elbow', 75)),
  type('lateralPipe', 'Lateral pipe', 'ft', 'materials',
    opt('c200-34', '3/4" PVC Class 200', 45), opt('s40-34', '3/4" PVC Sch 40', 60)),
  type('mainlinePipe', 'Mainline pipe', 'ft', 'materials',
    opt('s40-1', '1" PVC Sch 40', 95), opt('c200-1', '1" PVC Class 200', 70)),
  type('valve', 'Valve', 'each', 'materials', opt('valve1', '1" valve', 30_00)),
  type('valveBox', 'Valve box', 'each', 'materials',
    opt('round10', '10" round box', 12_00), opt('jumbo12', '12" jumbo box', 28_00)),
  type('wire', 'Valve wire', 'ft', 'materials',
    opt('18-5', '18/5', 35, 5), opt('18-7', '18/7', 55, 7), opt('18-9', '18/9', 80, 9), opt('18-13', '18/13', 1_20, 13)),
  type('dripTubing', 'Drip tubing', 'ft', 'materials', opt('inline12', '1/2" inline drip', 18)),
  type('dripKit', 'Drip zone kit', 'each', 'materials', opt('kit', 'Drip zone kit (filter + regulator)', 40_00)),
  type('glueKit', 'Glue kit', 'each', 'materials', opt('glue', 'PVC primer + cement', 18_00)),
  type('controller', 'Controller', 'each', 'equipment',
    opt('basic', 'Basic controller', 150_00), opt('smart', 'Wi-Fi smart controller', 320_00)),
  type('rainSensor', 'Rain sensor', 'each', 'equipment', opt('wired', 'Wired rain sensor', 35_00)),
  type('backflow', 'Backflow', 'each', 'equipment',
    opt('pvb', 'PVB backflow', 200_00), opt('rpz', 'RPZ backflow', 780_00)),
];

export const DEFAULT_CATALOG = Object.fromEntries(TYPES.map((t) => [t.id, t])) as Catalog;

/**
 * Saved catalog over the defaults. His options replace the default list for a
 * type (so deletions stick); types added later get their defaults.
 */
export function mergeCatalog(saved: Partial<Catalog> | undefined): Catalog {
  return Object.fromEntries(PART_TYPE_IDS.map((id) => {
    const d = DEFAULT_CATALOG[id];
    const s = saved?.[id];
    const options = structuredClone(s?.options?.length ? s.options : d.options);
    const wanted = s?.defaultOptionId ?? d.defaultOptionId;
    const defaultOptionId = options.some((o) => o.id === wanted) ? wanted : options[0].id;
    return [id, { ...d, options, defaultOptionId }];
  })) as Catalog;
}

/** The option with `id`, or the type's default when there is no such option. */
export function partOption(t: PartType, id?: string): PartOption {
  return t.options.find((o) => o.id === id)
    ?? t.options.find((o) => o.id === t.defaultOptionId)
    ?? t.options[0];
}

/** Delete an option, but never the last one of a type. */
export function removeOption(t: PartType, id: string): boolean {
  if (t.options.length <= 1) return false;
  t.options = t.options.filter((o) => o.id !== id);
  if (t.defaultOptionId === id) t.defaultOptionId = t.options[0].id;
  return true;
}
