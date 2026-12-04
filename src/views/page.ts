// Frame for the full-screen pages (settings, quote): a header with Back.

import { $, h } from '../dom';

export function showPage(title: string, backHash: string, body: HTMLElement): void {
  const page = $('page');
  page.replaceChildren(
    h('div', { class: 'page-head' },
      h('a', { class: 'btn', href: backHash }, '‹ Back'),
      h('div', { class: 'title' }, title),
    ),
    body,
  );
  page.hidden = false;
}

export function hidePage(): void {
  $('page').hidden = true;
  $('page').replaceChildren();
}
