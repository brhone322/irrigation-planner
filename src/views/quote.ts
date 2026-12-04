// Quote tab (inside the property panel) and the full-screen quote page.

import type { Property, QuoteDetail, SavedQuote } from '../core/model';
import type { ControllerChoice, InstallChoices } from '../core/pricing';
import { formatMoney, installQuote } from '../core/pricing';
import type { Settings } from '../core/settings';
import { DISCLAIMER } from '../designImage';
import { h } from '../dom';

export function defaultDraft(suggestedZones: number): InstallChoices {
  return { zones: suggestedZones, controller: 'basic', backflow: true, rainSensor: true, permit: true };
}

export function fmtDays(days: number): string {
  return `${days} workday${days === 1 ? '' : 's'}`;
}

export function validUntil(q: SavedQuote, s: Settings): string {
  const d = new Date(q.createdAt);
  d.setDate(d.getDate() + s.quoteValidDays);
  return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
}

export function fmtDate(iso: string): string {
  return new Date(iso).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
}

// ---------------- quote tab ----------------

export interface QuoteTabCallbacks {
  onDraftChange(): void; // save + re-render
  onCreate(note: string): void;
  onOpen(q: SavedQuote): void;
  onDelete(q: SavedQuote): void;
}

export function quoteTab(p: Property, s: Settings, suggestedZones: number, cb: QuoteTabCallbacks): HTMLElement {
  const draft = (p.quoteDraft ??= defaultDraft(suggestedZones));
  const q = installQuote(draft, s);

  const check = (label: string, key: 'backflow' | 'rainSensor' | 'permit') =>
    h('label', { class: 'check' },
      h('input', {
        type: 'checkbox', checked: draft[key],
        onchange: (e: Event) => {
          draft[key] = (e.target as HTMLInputElement).checked;
          cb.onDraftChange();
        },
      }),
      label,
    );

  const note = h('textarea', { rows: 2, placeholder: 'Optional note for the customer' });

  return h('div', {},
    h('div', { class: 'row space' },
      h('label', { class: 'field grow' }, h('span', {}, 'Zones'),
        h('div', { class: 'stepper' },
          h('button', { class: 'btn', onclick: () => { draft.zones = Math.max(0, draft.zones - 1); cb.onDraftChange(); } }, '−'),
          h('input', {
            type: 'number', inputmode: 'numeric', min: 0, value: draft.zones,
            onchange: (e: Event) => {
              const v = parseInt((e.target as HTMLInputElement).value, 10);
              draft.zones = Number.isFinite(v) && v >= 0 ? v : 0;
              cb.onDraftChange();
            },
          }),
          h('button', { class: 'btn', onclick: () => { draft.zones += 1; cb.onDraftChange(); } }, '+'),
        ),
      ),
      suggestedZones !== draft.zones &&
        h('button', { class: 'btn small', onclick: () => { draft.zones = suggestedZones; cb.onDraftChange(); } }, `Use suggested (${suggestedZones})`),
    ),
    h('label', { class: 'field' }, h('span', {}, 'Controller'),
      h('select', {
        value: draft.controller,
        onchange: (e: Event) => {
          draft.controller = (e.target as HTMLSelectElement).value as ControllerChoice;
          cb.onDraftChange();
        },
      },
        h('option', { value: 'none' }, 'None / keep existing'),
        h('option', { value: 'basic' }, `Basic (${formatMoney(s.prices.controllerBasic)})`),
        h('option', { value: 'smart' }, `Wi-Fi smart (${formatMoney(s.prices.controllerSmart)})`),
      ),
    ),
    h('div', { class: 'checks' },
      check('Backflow preventer', 'backflow'),
      check('Rain sensor', 'rainSensor'),
      check('Permit', 'permit'),
    ),
    lineItemTable(q.lineItems, q.total),
    h('p', { class: 'estimate' }, `Estimated time: ${fmtDays(q.workdays)} (${q.laborHours} labor hours)`),
    h('label', { class: 'field' }, h('span', {}, 'Note on quote'), note),
    h('button', {
      class: 'btn primary wide',
      disabled: q.lineItems.length === 0,
      onclick: () => cb.onCreate(note.value.trim()),
    }, 'Create quote'),
    p.quotes.length > 0 && h('h3', {}, 'Quotes'),
    [...p.quotes].reverse().map((sq) =>
      h('div', { class: 'card row space' },
        h('div', { class: 'grow', onclick: () => cb.onOpen(sq), style: 'cursor:pointer' },
          h('div', { class: 'card-title' }, `#${sq.number} · ${formatMoney(sq.total)}`),
          h('div', { class: 'muted' }, fmtDate(sq.createdAt)),
        ),
        h('button', { class: 'btn small', onclick: () => cb.onOpen(sq) }, 'Open'),
        h('button', { class: 'btn small danger', onclick: () => confirm(`Delete quote #${sq.number}?`) && cb.onDelete(sq) }, 'Delete'),
      ),
    ),
  );
}

function lineItemTable(items: SavedQuote['lineItems'], total: number): HTMLElement {
  return h('table', { class: 'lines' },
    h('thead', {}, h('tr', {}, h('th', {}, 'Item'), h('th', { class: 'num' }, 'Qty'), h('th', { class: 'num' }, 'Amount'))),
    h('tbody', {},
      items.map((i) =>
        h('tr', {},
          h('td', {}, i.label, i.qty > 1 ? h('div', { class: 'muted' }, `${formatMoney(i.unitPrice)} each`) : ''),
          h('td', { class: 'num' }, String(i.qty)),
          h('td', { class: 'num' }, formatMoney(i.total)),
        ),
      ),
      h('tr', { class: 'total' }, h('td', {}, 'Total'), h('td', {}), h('td', { class: 'num' }, formatMoney(total))),
    ),
  );
}

// ---------------- quote page ----------------

export interface QuotePageCallbacks {
  onDetailChange(detail: QuoteDetail): void;
  onShare(): void;
}

/** `image` is filled in asynchronously by the caller once rendered. */
export function quotePage(p: Property, q: SavedQuote, s: Settings, image: HTMLElement, cb: QuotePageCallbacks): HTMLElement {
  const seg = (detail: QuoteDetail, label: string) =>
    h('button', { class: `seg${q.detail === detail ? ' active' : ''}`, onclick: () => cb.onDetailChange(detail) }, label);

  return h('div', { class: 'page-body' },
    h('div', { class: 'row space no-print' },
      h('div', { class: 'segmented' }, seg('zones', 'Zones only'), seg('full', 'Full detail')),
      h('button', { class: 'btn primary', onclick: cb.onShare }, 'Share PDF'),
    ),
    h('p', { class: 'muted no-print' },
      q.detail === 'zones'
        ? 'Customer sees zones, controller, backflow and rain sensor. Valves and notes stay private.'
        : 'Customer sees every pin you placed.'),
    h('article', { class: 'quote-doc' },
      h('header', { class: 'row space top' },
        h('div', {},
          h('div', { class: 'biz' }, s.businessName),
          s.businessPhone && h('div', { class: 'muted' }, s.businessPhone),
        ),
        h('div', { class: 'right' },
          h('div', { class: 'doc-title' }, 'Quote'),
          h('div', { class: 'muted' }, `#${q.number}`),
          h('div', { class: 'muted' }, fmtDate(q.createdAt)),
        ),
      ),
      h('div', { class: 'for' },
        h('div', { class: 'muted' }, 'Prepared for'),
        h('div', {}, p.customerName || '—'),
        p.address && h('div', {}, p.address),
        p.phone && h('div', {}, p.phone),
      ),
      image,
      lineItemTable(q.lineItems, q.total),
      h('p', { class: 'estimate' }, `Estimated time: ${fmtDays(q.workdays)}`),
      q.note && h('p', {}, q.note),
      h('p', { class: 'muted small' }, `${DISCLAIMER} Valid until ${validUntil(q, s)}.`),
    ),
  );
}
