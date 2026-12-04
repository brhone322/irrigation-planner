// Business settings: every number the quoting math uses lives here.
// These defaults are PLACEHOLDERS (rough Florida ballparks), meant to be
// overwritten by the installer on the Settings screen.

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
    headReplacement: number;
    valveRebuild: number;
  };
  labor: {
    hoursPerZone: number;
    crewSize: number;
    hoursPerDay: number;
  };
  zoneRules: Record<HeadType, ZoneRule>;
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
    headReplacement: 35_00,
    valveRebuild: 120_00,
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
  };
}
