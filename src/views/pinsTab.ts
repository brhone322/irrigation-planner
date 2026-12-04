// Pins tab: one editable card per pin.

import { PIN_KINDS, pinKindInfo, type Pin, type PinKind, type Property } from '../core/model';
import { addPinTask, clampReductions, removePinTask, type RepairTaskTemplate } from '../core/repairs';
import { h, toast } from '../dom';
import { field, type EditCallbacks } from './common';

export interface PinsTabCallbacks extends EditCallbacks {
  showPin(pin: Pin): void; // pan the map to it and select it
}

export function pinsTab(
  p: Property,
  selectedId: string | undefined,
  templates: readonly RepairTaskTemplate[],
  cb: PinsTabCallbacks,
): HTMLElement {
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
              clampReductions(p.pins, p.repairDraft);
              cb.save();
              cb.select(undefined);
            },
          }, 'Delete'),
        ),
        field('Type', h('select', {
          value: pin.kind,
          onchange: (e: Event) => {
            pin.kind = (e.target as HTMLSelectElement).value as PinKind;
            clampReductions(p.pins, p.repairDraft);
            cb.save();
            cb.redrawMap();
            cb.rerender();
          },
        }, PIN_KINDS.map((k) => h('option', { value: k.kind }, k.label)))),
        field('Note', h('textarea', {
          rows: 2, placeholder: 'e.g. valves 1–3, lid under mulch by AC unit',
          oninput: (e: Event) => { pin.note = (e.target as HTMLTextAreaElement).value; cb.saveSoon(); },
        }, pin.note)),
        pin.kind === 'problem' && repairTasks(p, pin, templates, cb),
        h('p', { class: 'muted' }, 'Drag the pin on the map to move it.'),
      );
    }),
  );
}

/** A problem spot's repair tasks, which start his next repair quote. */
function repairTasks(p: Property, pin: Pin, templates: readonly RepairTaskTemplate[], cb: PinsTabCallbacks): HTMLElement {
  const changed = () => {
    cb.save();
    cb.rerender();
  };
  const select = h('select', { class: 'grow', 'aria-label': 'Repair task' },
    templates.map((t) => h('option', { value: t.id }, t.name)));
  const qty = h('input', { type: 'number', inputmode: 'numeric', min: 1, step: 1, value: 1, 'aria-label': 'Quantity' });

  return h('div', {},
    h('div', { class: 'part-group' }, 'Repair tasks'),
    (pin.tasks ?? []).map((t) =>
      h('div', { class: 'part row space' },
        h('span', { class: 'grow' }, `${templates.find((x) => x.id === t.templateId)?.name ?? '(deleted task)'} ×${t.qty}`),
        h('button', {
          class: 'btn small danger',
          onclick: () => {
            removePinTask(pin, t.templateId);
            clampReductions(p.pins, p.repairDraft);
            changed();
          },
        }, 'Remove'),
      ),
    ),
    templates.length === 0
      ? h('p', { class: 'muted' }, 'No repair tasks set up. Add some under Settings → Repair tasks.')
      : h('div', { class: 'part' },
          h('div', { class: 'row' }, select, qty),
          h('button', {
            class: 'btn wide',
            onclick: () => {
              const n = parseInt(qty.value, 10);
              if (!(n > 0)) return toast('Enter a quantity');
              addPinTask(pin, select.value, n);
              changed();
            },
          }, 'Add repair task'),
        ),
  );
}
