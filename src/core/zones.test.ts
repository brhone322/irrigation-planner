import { describe, expect, it } from 'vitest';
import { DEFAULT_SETTINGS } from './settings';
import { suggestZones } from './zones';

const rules = DEFAULT_SETTINGS.zoneRules; // spray 1200 sqft/12 gpm, rotor 4000/12, drip 800/6

describe('suggestZones', () => {
  it('returns zero zones with no areas', () => {
    expect(suggestZones([], rules).totalZones).toBe(0);
  });

  it('groups areas by head type and rounds up', () => {
    const s = suggestZones(
      [
        { headType: 'spray', sqft: 1000 },
        { headType: 'spray', sqft: 500 }, // 1500 spray -> 2 zones
        { headType: 'rotor', sqft: 9000 }, // -> 3 zones
        { headType: 'drip', sqft: 300 }, // -> 1 zone
      ],
      rules,
    );
    expect(s.byHeadType.spray).toEqual({ sqft: 1500, zones: 2, flowLimited: false });
    expect(s.byHeadType.rotor.zones).toBe(3);
    expect(s.byHeadType.drip.zones).toBe(1);
    expect(s.totalZones).toBe(6);
  });

  it('adds zones when the water supply is weaker than the design flow', () => {
    // 6 gpm available vs 12 gpm design: each spray zone covers half -> 600 sqft
    const s = suggestZones([{ headType: 'spray', sqft: 2400 }], rules, 6);
    expect(s.byHeadType.spray).toEqual({ sqft: 2400, zones: 4, flowLimited: true });
  });

  it('ignores available flow at or above the design flow', () => {
    const s = suggestZones([{ headType: 'spray', sqft: 2400 }], rules, 20);
    expect(s.byHeadType.spray.zones).toBe(2);
    expect(s.byHeadType.spray.flowLimited).toBe(false);
  });
});
