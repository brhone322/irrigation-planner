// Top bar: address search on the home screen, title and back button in a property.

import { propertyTitle, type Property } from '../core/model';
import { h } from '../dom';

export interface TopbarCallbacks {
  onSearch(query: string): void;
  onLocate(): void;
  onBack(): void;
}

export function topbar(property: Property | null, cb: TopbarCallbacks): HTMLElement {
  const locate = () => h('button', { type: 'button', class: 'btn', title: 'My location', onclick: () => cb.onLocate() }, '◎');

  if (property) {
    return h('div', { class: 'titlebar' },
      h('button', { class: 'btn', onclick: () => cb.onBack() }, '‹ Properties'),
      h('div', { class: 'title' }, propertyTitle(property)),
      locate(),
    );
  }

  const input = h('input', { type: 'search', placeholder: 'Search address…', enterkeyhint: 'search', autocomplete: 'street-address' });
  return h(
    'form',
    {
      class: 'search',
      onsubmit: (e: Event) => {
        e.preventDefault();
        const q = input.value.trim();
        if (!q) return;
        input.blur();
        cb.onSearch(q);
      },
    },
    input,
    h('button', { type: 'submit', class: 'btn primary' }, 'Search'),
    locate(),
    h('a', { class: 'btn', title: 'Settings', href: '#/settings' }, '⚙'),
  );
}
