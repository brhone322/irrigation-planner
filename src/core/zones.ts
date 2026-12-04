// Zone suggestion: how many zones a property needs, from traced areas.
//
// Rule: areas are grouped by head type (spray, rotor and drip never share a
// zone). Each head type covers `sqftPerZone` at its full design flow
// `gpmPerZone`. If the property's water source supplies less than that
// (`availableGpm`), each zone must shrink in proportion, so more zones.

import type { HeadType, Settings } from './settings';
import { HEAD_TYPES } from './settings';

export interface AreaForZoning {
  headType: HeadType;
  sqft: number;
}

export interface ZoneSuggestion {
  byHeadType: Record<HeadType, { sqft: number; zones: number; flowLimited: boolean }>;
  totalZones: number;
}

export function suggestZones(
  areas: readonly AreaForZoning[],
  rules: Settings['zoneRules'],
  availableGpm?: number,
): ZoneSuggestion {
  const byHeadType = {} as ZoneSuggestion['byHeadType'];
  let totalZones = 0;

  for (const head of HEAD_TYPES) {
    const sqft = areas.filter((a) => a.headType === head).reduce((s, a) => s + a.sqft, 0);
    const rule = rules[head];
    const flowLimited = availableGpm !== undefined && availableGpm > 0 && availableGpm < rule.gpmPerZone;
    const coverage = flowLimited ? rule.sqftPerZone * (availableGpm / rule.gpmPerZone) : rule.sqftPerZone;
    const zones = sqft > 0 ? Math.ceil(sqft / coverage) : 0;
    byHeadType[head] = { sqft, zones, flowLimited };
    totalZones += zones;
  }

  return { byHeadType, totalZones };
}
