// Pins tab: one editable card per pin.

import { PIN_KINDS, pinKindInfo, type Pin, type PinKind, type Property } from '../core/model';
import { h } from '../dom';
import { field, type EditCallbacks } from './common';

export interface PinsTabCallbacks extends EditCallbacks {
  showPin(pin: Pin): void; // pan the map to it and select it
}

export function pinsTab(p: Property, selectedId: string | undefined, cb: PinsTabCallbacks): HTMLElement {
  if (p.pins.length === 0) return h('p', { class: 'muted' }, 'No pins yet. Tap “+ Pin” to mark the controller, valves, backflow and so on.');
  return h('div', {},
    p.pins.map((pin) => {
      const info = pinKindInfo(pin.kind);
      return h('div', { class: `card${pin.id === selectedId ? ' selected' : ''}`, id: `card-${pin.id}` },
        h('div', { class: 'row space' },
          h('div', { class: 'card-title', onclick: () => cb.showPin(pin) },
            h('span', { class: 'pin small', style: `background:${info.color}` }, info.letter), ' ', info.label),
          h('button', {
            class: 'btn danger small',
            onclick: () => {
              if (!confirm(`Delete this ${info.label.toLowerCase()} pin?`)) return;
              p.pins = p.pins.filter((x) => x.id !== pin.id);
              cb.save();
              cb.select(undefined);
            },
          }, 'Delete'),
        ),
        field('Type', h('select', {
          value: pin.kind,
          onchange: (e: Event) => {
            pin.kind = (e.target as HTMLSelectElement).value as PinKind;
            cb.save();
            cb.redrawMap();
            cb.rerender();
          },
        }, PIN_KINDS.map((k) => h('option', { value: k.kind }, k.label)))),
        field('Note', h('textarea', {
          rows: 2, placeholder: 'e.g. valves 1–3, lid under mulch by AC unit',
          oninput: (e: Event) => { pin.note = (e.target as HTMLTextAreaElement).value; cb.saveSoon(); },
        }, pin.note)),
        h('p', { class: 'muted' }, 'Drag the pin on the map to move it.'),
      );
    }),
  );
}
