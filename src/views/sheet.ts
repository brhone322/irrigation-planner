// Frame for the bottom sheet: the collapse handle above whatever it holds.

import { h } from '../dom';

export function sheetFrame(collapsed: boolean, content: HTMLElement, onToggle: () => void): HTMLElement[] {
  const handle = h('button', {
    class: 'handle',
    'aria-label': collapsed ? 'Expand panel' : 'Collapse panel',
    onclick: () => onToggle(),
  });
  return [handle, content];
}
