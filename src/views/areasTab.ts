// Areas tab: one editable card per traced area.

import { polygonAreaSqft } from '../core/geo';
import { HEAD_COLORS, HEAD_LABELS, type Property, type Surface } from '../core/model';
import { HEAD_TYPES, type HeadType } from '../core/settings';
import { h } from '../dom';
import { field, fmtSqft, type EditCallbacks } from './common';

export function areasTab(p: Property, selectedId: string | undefined, cb: EditCallbacks): HTMLElement {
  if (p.areas.length === 0) return h('p', { class: 'muted' }, 'No areas yet. Tap “✎ Trace area” to outline a lawn or bed.');
  return h('div', {},
    p.areas.map((a, i) => {
      const card = h('div', { class: `card${a.id === selectedId ? ' selected' : ''}`, id: `card-${a.id}` },
        h('div', { class: 'row space' },
          h('div', { class: 'card-title', onclick: () => cb.select(a.id) },
            h('span', { class: 'swatch', style: `background:${HEAD_COLORS[a.headType]}` }),
            `Area ${i + 1} · ${fmtSqft(polygonAreaSqft(a.ring))}`),
          h('button', {
            class: 'btn danger small',
            onclick: () => {
              if (!confirm('Delete this area?')) return;
              p.areas = p.areas.filter((x) => x.id !== a.id);
              cb.save();
              cb.select(undefined);
            },
          }, 'Delete'),
        ),
        h('div', { class: 'fields' },
          field('Surface', h('select', {
            value: a.surface,
            onchange: (e: Event) => {
              a.surface = (e.target as HTMLSelectElement).value as Surface;
              cb.save();
              cb.redrawMap();
            },
          }, h('option', { value: 'turf' }, 'Turf'), h('option', { value: 'bed' }, 'Bed'))),
          field('Heads', h('select', {
            value: a.headType,
            onchange: (e: Event) => {
              a.headType = (e.target as HTMLSelectElement).value as HeadType;
              cb.save();
              cb.redrawMap();
              cb.rerender();
            },
          }, HEAD_TYPES.map((t) => h('option', { value: t }, HEAD_LABELS[t])))),
          field('Zone #', h('input', {
            type: 'number', inputmode: 'numeric', min: 1, value: a.zone ?? '',
            onchange: (e: Event) => {
              const v = parseInt((e.target as HTMLInputElement).value, 10);
              a.zone = Number.isFinite(v) && v > 0 ? v : undefined;
              cb.save();
              cb.redrawMap();
            },
          })),
        ),
        field('Note', h('input', {
          type: 'text', value: a.note, placeholder: 'e.g. shady, slopes toward street',
          oninput: (e: Event) => { a.note = (e.target as HTMLInputElement).value; cb.saveSoon(); },
        })),
        a.id === selectedId && h('p', { class: 'muted' }, 'Drag the white corner points on the map to adjust the shape.'),
      );
      return card;
    }),
  );
}
