// Bits shared by the property panel tabs.

import { h } from '../dom';

export interface EditCallbacks {
  save(): void; // save now
  saveSoon(): void; // debounced, for typing
  redrawMap(): void;
  rerender(): void; // redraw the panel
  select(id: string | undefined): void;
}

export const fmtSqft = (n: number) => `${Math.round(n).toLocaleString('en-US')} ft²`;

export function field(label: string, input: HTMLElement): HTMLElement {
  return h('label', { class: 'field' }, h('span', {}, label), input);
}
