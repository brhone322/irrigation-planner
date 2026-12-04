// Floating map tools: add a pin, trace an area, and the banners while doing so.

import { PIN_KINDS, pinKindInfo, type PinKind } from '../core/model';
import { h } from '../dom';

export type Mode = { kind: 'idle' } | { kind: 'pickPin' } | { kind: 'placePin'; pinKind: PinKind } | { kind: 'trace' };

export interface ToolsCallbacks {
  onMode(mode: Mode): void;
  onUndoPoint(): void;
  onFinishTrace(): void;
}

export function mapTools(m: Mode, cb: ToolsCallbacks): HTMLElement[] {
  const cancel = () => h('button', { class: 'btn', onclick: () => cb.onMode({ kind: 'idle' }) }, 'Cancel');

  switch (m.kind) {
    case 'idle':
      return [
        h('button', { class: 'btn tool', onclick: () => cb.onMode({ kind: 'pickPin' }) }, '+ Pin'),
        h('button', { class: 'btn tool', onclick: () => cb.onMode({ kind: 'trace' }) }, '✎ Trace area'),
      ];
    case 'pickPin':
      return [
        h('div', { class: 'banner' }, 'What are you marking?'),
        h('div', { class: 'pin-grid' },
          PIN_KINDS.map((k) =>
            h('button', { class: 'btn', onclick: () => cb.onMode({ kind: 'placePin', pinKind: k.kind }) },
              h('span', { class: 'pin small', style: `background:${k.color}` }, k.letter), ' ', k.label),
          ),
        ),
        cancel(),
      ];
    case 'placePin':
      return [h('div', { class: 'banner' }, `Tap the map to place: ${pinKindInfo(m.pinKind).label}`), cancel()];
    case 'trace':
      return [
        h('div', { class: 'banner' }, 'Tap each corner. Tap the first point or Finish to close.'),
        h('div', { class: 'row' },
          h('button', { class: 'btn', onclick: () => cb.onUndoPoint() }, 'Undo point'),
          h('button', { class: 'btn primary', onclick: () => cb.onFinishTrace() }, 'Finish'),
          cancel(),
        ),
      ];
  }
}
