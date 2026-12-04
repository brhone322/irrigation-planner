// Home panel: address search results and the saved properties list.

import type { LatLng } from '../core/geo';
import { propertyTitle, type Property } from '../core/model';
import { formatVisitDate, lastVisitDate } from '../core/visits';
import { h } from '../dom';
import type { GeocodeResult } from '../geocode';

export interface HomeCallbacks {
  onShowResult(position: LatLng): void;
  onStartProperty(position: LatLng, address: string): void;
  onNewAtMapCenter(): void;
}

/** The list is filled in once `properties` resolves. */
export function homeSheet(results: GeocodeResult[], properties: Promise<Property[]>, cb: HomeCallbacks): HTMLElement {
  const body = h('div', { class: 'sheet-body' });

  if (results.length) {
    body.append(
      h('h3', {}, 'Search results'),
      ...results.map((r) =>
        h('div', { class: 'card' },
          h('div', { class: 'card-title', onclick: () => cb.onShowResult(r.position) }, r.label),
          h('button', { class: 'btn primary', onclick: () => cb.onStartProperty(r.position, r.label) }, 'Start property here'),
        ),
      ),
    );
  }

  body.append(
    h('div', { class: 'row space' },
      h('h3', {}, 'Properties'),
      h('button', { class: 'btn', onclick: () => cb.onNewAtMapCenter() }, '+ New at map center'),
    ),
  );
  const list = h('div', {}, h('p', { class: 'muted' }, 'Loading…'));
  body.append(list);
  void properties.then((props) => {
    list.replaceChildren(
      ...(props.length
        ? props.map((p) => {
            const lastVisit = lastVisitDate(p.visits);
            return h('a', { class: 'card link', href: `#/p/${p.id}` },
              h('div', { class: 'card-title' }, propertyTitle(p)),
              h('div', { class: 'muted' },
                [p.customerName ? p.address : '', `${p.areas.length} areas · ${p.pins.length} pins`].filter(Boolean).join(' · ')),
              lastVisit && h('div', { class: 'muted' }, `Last visit: ${formatVisitDate(lastVisit)}`),
            );
          })
        : [h('p', { class: 'muted' }, 'No properties yet. Search an address above, then tap “Start property here”.')]),
    );
  });
  return body;
}
