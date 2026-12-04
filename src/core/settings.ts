// Business settings: every number the quoting math uses lives here.
// These defaults are PLACEHOLDERS (rough Florida ballparks), meant to be
// overwritten by the installer on the Settings screen.

import { DEFAULT_CATALOG, mergeCatalog, type Catalog } from './catalog';
import { DEFAULT_REPAIR_TASKS, type RepairTaskTemplate } from './repairs';

/** Cost-plus: labor + parts with markup. Per zone: one flat price per zone. */
export type PricingMode = 'costPlus' | 'perZone';

/** Rules the cost-plus estimate uses. */
export interface EstimatingRules {
  sprayHeadSpacingFt: number;
  rotorHeadSpacingFt: number;
  dripTubingFtPerSqft: number;
  fittingsPerHead: number;
  mainlineFactor: number;
  mainlineFallbackFt: number;
  wireFactor: number;
  wireFallbackFt: number;
  spareConductors: number;
  valvesPerBox: number;
  /** Cents per hour. */
  laborRate: number;
  hoursPerHead: number;
  hoursPer100FtTrench: number;
  hoursPerValve: number;
  setupHours: number;
  markupPercent: number;
}

export type HeadType = 'spray' | 'rotor' | 'drip';

export const HEAD_TYPES: readonly HeadType[] = ['spray', 'rotor', 'drip'];

export interface ZoneRule {
  /** Square feet one zone of this head type covers at full design flow. */
  sqftPerZone: number;
  /** Gallons per minute one full zone of this type draws. */
  gpmPerZone: number;
}

export interface Settings {
  businessName: string;
  businessPhone: string;
  /** Shown on quotes: "Valid for N days". */
  quoteValidDays: number;
  /** Optional ArcGIS Location Platform key for Esri imagery. Blank = keyless. */
  imageryApiKey: string;
  /** All prices are whole cents to avoid floating-point money. */
  prices: {
    perZone: number;
    controllerBasic: number;
    controllerSmart: number;
    backflow: number;
    rainSensor: number;
    permit: number;
    serviceCall: number;
  };
  labor: {
    hoursPerZone: number;
    crewSize: number;
    hoursPerDay: number;
  };
  zoneRules: Record<HeadType, ZoneRule>;
  pricingMode: PricingMode;
  estimating: EstimatingRules;
  catalog: Catalog;
  /** What repair quotes are built from. */
  repairTasks: RepairTaskTemplate[];
}

export const DEFAULT_SETTINGS: Settings = {
  businessName: 'Your Irrigation Co.',
  businessPhone: '',
  quoteValidDays: 30,
  imageryApiKey: '',
  prices: {
    perZone: 650_00,
    controllerBasic: 250_00,
    controllerSmart: 450_00,
    backflow: 450_00,
    rainSensor: 125_00,
    permit: 150_00,
    serviceCall: 85_00,
  },
  labor: {
    hoursPerZone: 3.5,
    crewSize: 1,
    hoursPerDay: 8,
  },
  zoneRules: {
    spray: { sqftPerZone: 1200, gpmPerZone: 12 },
    rotor: { sqftPerZone: 4000, gpmPerZone: 12 },
    drip: { sqftPerZone: 800, gpmPerZone: 6 },
  },
  pricingMode: 'costPlus',
  estimating: {
    sprayHeadSpacingFt: 12,
    rotorHeadSpacingFt: 35,
    dripTubingFtPerSqft: 0.75,
    fittingsPerHead: 2,
    mainlineFactor: 1.3,
    mainlineFallbackFt: 50,
    wireFactor: 1.2,
    wireFallbackFt: 50,
    spareConductors: 1,
    valvesPerBox: 3,
    laborRate: 85_00,
    hoursPerHead: 0.25,
    hoursPer100FtTrench: 0.5,
    hoursPerValve: 1,
    setupHours: 2,
    markupPercent: 30,
  },
  catalog: DEFAULT_CATALOG,
  repairTasks: DEFAULT_REPAIR_TASKS,
};

/** Merge saved settings over defaults so new fields added later get defaults. */
export function withDefaults(saved: Partial<Settings> | undefined): Settings {
  const d = DEFAULT_SETTINGS;
  if (!saved) return structuredClone(d);
  return {
    businessName: saved.businessName ?? d.businessName,
    businessPhone: saved.businessPhone ?? d.businessPhone,
    quoteValidDays: saved.quoteValidDays ?? d.quoteValidDays,
    imageryApiKey: saved.imageryApiKey ?? d.imageryApiKey,
    prices: { ...d.prices, ...saved.prices },
    labor: { ...d.labor, ...saved.labor },
    zoneRules: {
      spray: { ...d.zoneRules.spray, ...saved.zoneRules?.spray },
      rotor: { ...d.zoneRules.rotor, ...saved.zoneRules?.rotor },
      drip: { ...d.zoneRules.drip, ...saved.zoneRules?.drip },
    },
    pricingMode: saved.pricingMode ?? d.pricingMode,
    estimating: { ...d.estimating, ...saved.estimating },
    catalog: mergeCatalog(saved.catalog),
    // His list replaces the defaults, so deleted tasks stay deleted.
    repairTasks: structuredClone(saved.repairTasks ?? d.repairTasks),
  };
}
