// Summary tab: square footage and suggested zones by head type.

import { polygonAreaSqft } from '../core/geo';
import { HEAD_COLORS, HEAD_LABELS, type Property } from '../core/model';
import { HEAD_TYPES, type Settings } from '../core/settings';
import { suggestZones, type ZoneSuggestion } from '../core/zones';
import { h } from '../dom';
import { fmtSqft } from './common';

export function zoningFor(p: Property, s: Settings): ZoneSuggestion {
  return suggestZones(
    p.areas.map((a) => ({ headType: a.headType, sqft: polygonAreaSqft(a.ring) })),
    s.zoneRules,
    p.availableGpm,
  );
}

export function summaryTab(p: Property, zoning: ZoneSuggestion): HTMLElement {
  if (p.areas.length === 0) {
    return h('p', { class: 'muted' }, 'Trace the lawn and bed areas to get square footage and a suggested zone count.');
  }
  const numbered = new Set(p.areas.map((a) => a.zone).filter((z) => z !== undefined)).size;
  const anyFlowLimited = HEAD_TYPES.some((t) => zoning.byHeadType[t].flowLimited);
  return h('div', {},
    h('table', { class: 'summary' },
      h('thead', {}, h('tr', {}, h('th', {}, 'Type'), h('th', {}, 'Area'), h('th', {}, 'Zones'))),
      h('tbody', {},
        HEAD_TYPES.filter((t) => zoning.byHeadType[t].sqft > 0).map((t) =>
          h('tr', {},
            h('td', {}, h('span', { class: 'swatch', style: `background:${HEAD_COLORS[t]}` }), HEAD_LABELS[t]),
            h('td', {}, fmtSqft(zoning.byHeadType[t].sqft)),
            h('td', {}, String(zoning.byHeadType[t].zones), zoning.byHeadType[t].flowLimited ? ' *' : ''),
          ),
        ),
        h('tr', { class: 'total' }, h('td', {}, 'Suggested total'), h('td', {}), h('td', {}, String(zoning.totalZones))),
      ),
    ),
    anyFlowLimited && h('p', { class: 'muted' }, `* More zones because the water source supplies only ${p.availableGpm} GPM.`),
    p.availableGpm === undefined && h('p', { class: 'muted' }, 'Tip: add the available GPM under Details to account for water supply.'),
    numbered > 0 && h('p', {}, `You've numbered ${numbered} zone${numbered === 1 ? '' : 's'} on the map.`),
  );
}
