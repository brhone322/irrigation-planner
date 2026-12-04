// Details tab: customer info, water supply, notes, delete property.

import { propertyTitle, type Property } from '../core/model';
import { h } from '../dom';
import { field } from './common';

export interface DetailsTabCallbacks {
  save(): void;
  saveSoon(): void;
  onTitleChange(): void; // customer name or address edited
  onDeleteProperty(): void; // already confirmed
}

export function detailsTab(p: Property, cb: DetailsTabCallbacks): HTMLElement {
  const text = (label: string, key: 'customerName' | 'phone' | 'address', type = 'text') =>
    field(label, h('input', {
      type, value: p[key],
      autocomplete: key === 'phone' ? 'tel' : 'off',
      oninput: (e: Event) => {
        p[key] = (e.target as HTMLInputElement).value;
        cb.saveSoon();
        if (key !== 'phone') cb.onTitleChange();
      },
    }));
  return h('div', {},
    text('Customer name', 'customerName'),
    text('Phone', 'phone', 'tel'),
    p.phone && h('p', {}, h('a', { href: `tel:${p.phone.replace(/[^\d+]/g, '')}` }, `Call ${p.phone}`)),
    text('Address', 'address'),
    field('Available water (GPM)', h('input', {
      type: 'number', inputmode: 'decimal', min: 0, step: 0.5, value: p.availableGpm ?? '', placeholder: 'unknown',
      onchange: (e: Event) => {
        const v = parseFloat((e.target as HTMLInputElement).value);
        p.availableGpm = Number.isFinite(v) && v > 0 ? v : undefined;
        cb.save();
      },
    })),
    field('Notes', h('textarea', {
      rows: 4, placeholder: 'Gate code, dog, controller brand, anything',
      oninput: (e: Event) => { p.notes = (e.target as HTMLTextAreaElement).value; cb.saveSoon(); },
    }, p.notes)),
    h('button', {
      class: 'btn danger',
      onclick: () => {
        if (confirm(`Delete “${propertyTitle(p)}” and everything on it? This cannot be undone.`)) cb.onDeleteProperty();
      },
    }, 'Delete property'),
  );
}
