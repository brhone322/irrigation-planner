// Quote tab (inside the property panel) and the full-screen quote page.

import { chosenOptionId, quoteFootnote } from '../core/estimate';
import { QUOTE_KIND_LABELS, type Property, type QuoteDetail, type QuoteDraft, type QuoteKind, type SavedQuote } from '../core/model';
import type { ControllerChoice, InstallChoices } from '../core/pricing';
import { formatMoney, installQuote } from '../core/pricing';
import type { Settings } from '../core/settings';
import { DISCLAIMER } from '../designImage';
import { h } from '../dom';
import { estimateSection } from './estimateSection';
import { repairSection } from './repairSection';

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

/** Quote lines that carry their own quantity (or none), so there is no Qty column. */
export function hidesQty(q: SavedQuote): boolean {
  return q.kind === 'repair' || q.pricingMode === 'costPlus';
}

export interface QuoteTabCallbacks {
  onDraftChange(): void; // save + re-render
  onSwitchKind(): void; // re-render
  onCreate(kind: QuoteKind, note: string): void;
  onOpen(q: SavedQuote): void;
  onDelete(q: SavedQuote): void;
  onShareParts(text: string): void;
}

/** Which form each property's Quote tab is showing. In memory only. */
const shownKind = new Map<string, QuoteKind>();

export function quoteTab(p: Property, s: Settings, suggestedZones: number, cb: QuoteTabCallbacks): HTMLElement {
  const kind = shownKind.get(p.id) ?? 'install';
  const seg = (k: QuoteKind) =>
    h('button', {
      class: `seg${kind === k ? ' active' : ''}`,
      'aria-pressed': String(kind === k),
      onclick: () => {
        shownKind.set(p.id, k);
        cb.onSwitchKind();
      },
    }, QUOTE_KIND_LABELS[k]);

  return h('div', {},
    h('div', { class: 'segmented kind-switch' }, seg('install'), seg('repair')),
    kind === 'repair'
      ? repairSection(p, s, { onDraftChange: () => cb.onDraftChange(), onCreate: (note) => cb.onCreate('repair', note) })
      : installForm(p, s, suggestedZones, cb),
    quoteList(p, cb),
  );
}

function installForm(p: Property, s: Settings, suggestedZones: number, cb: QuoteTabCallbacks): HTMLElement {
  const draft: QuoteDraft = (p.quoteDraft ??= defaultDraft(suggestedZones));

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
  const costPlus = s.pricingMode === 'costPlus';
  const pricing = costPlus ? estimateSection(p, draft, s, cb) : flatPricing(draft, s);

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
    costPlus ? controllerPicker(draft, s, cb.onDraftChange) : flatControllerPicker(draft, s, cb.onDraftChange),
    h('div', { class: 'checks' },
      check('Backflow preventer', 'backflow'),
      check('Rain sensor', 'rainSensor'),
      check('Permit', 'permit'),
    ),
    pricing.body,
    h('label', { class: 'field' }, h('span', {}, 'Note on quote'), note),
    h('button', {
      class: 'btn primary wide',
      disabled: pricing.empty,
      onclick: () => cb.onCreate('install', note.value.trim()),
    }, 'Create quote'),
  );
}

function quoteList(p: Property, cb: QuoteTabCallbacks): HTMLElement {
  return h('div', {},
    p.quotes.length > 0 && h('h3', {}, 'Quotes'),
    [...p.quotes].reverse().map((sq) =>
      h('div', { class: 'card row space' },
        h('div', { class: 'grow', onclick: () => cb.onOpen(sq), style: 'cursor:pointer' },
          h('div', { class: 'card-title' }, `#${sq.number} · ${formatMoney(sq.total)}`),
          h('div', { class: 'muted' }, `${QUOTE_KIND_LABELS[sq.kind]} · ${fmtDate(sq.createdAt)}`),
        ),
        h('button', { class: 'btn small', onclick: () => cb.onOpen(sq) }, 'Open'),
        h('button', { class: 'btn small danger', onclick: () => confirm(`Delete quote #${sq.number}?`) && cb.onDelete(sq) }, 'Delete'),
      ),
    ),
  );
}

function flatPricing(draft: InstallChoices, s: Settings): { body: HTMLElement; empty: boolean } {
  const q = installQuote(draft, s);
  return {
    body: h('div', {},
      lineItemTable(q.lineItems, q.total),
      h('p', { class: 'estimate' }, `Estimated time: ${fmtDays(q.workdays)} (${q.laborHours} labor hours)`),
    ),
    empty: q.lineItems.length === 0,
  };
}

function flatControllerPicker(draft: InstallChoices, s: Settings, onChange: () => void): HTMLElement {
  return h('label', { class: 'field' }, h('span', {}, 'Controller'),
    h('select', {
      value: draft.controller,
      onchange: (e: Event) => {
        draft.controller = (e.target as HTMLSelectElement).value as ControllerChoice;
        onChange();
      },
    },
      h('option', { value: 'none' }, 'None / keep existing'),
      h('option', { value: 'basic' }, `Basic (${formatMoney(s.prices.controllerBasic)})`),
      h('option', { value: 'smart' }, `Wi-Fi smart (${formatMoney(s.prices.controllerSmart)})`),
    ),
  );
}

/** Cost-plus: pick a controller from the parts catalog. */
function controllerPicker(draft: QuoteDraft, s: Settings, onChange: () => void): HTMLElement {
  const type = s.catalog.controller;
  return h('label', { class: 'field' }, h('span', {}, 'Controller'),
    h('select', {
      value: draft.controller === 'none' ? '' : chosenOptionId('controller', draft, s.catalog),
      onchange: (e: Event) => {
        const id = (e.target as HTMLSelectElement).value;
        // `controller` stays meaningful for flat-per-zone mode too.
        draft.controller = id === '' ? 'none' : id === 'smart' ? 'smart' : 'basic';
        const overrides = (draft.optionOverrides ??= {});
        if (id === '' || id === type.defaultOptionId) delete overrides.controller;
        else overrides.controller = id;
        onChange();
      },
    },
      h('option', { value: '' }, 'None / keep existing'),
      type.options.map((o) => h('option', { value: o.id }, o.name)),
    ),
  );
}

/** Cost-plus (group totals) and repair ("Task ×2") quotes have no quantity column. */
function lineItemTable(items: SavedQuote['lineItems'], total: number, grouped = false): HTMLElement {
  return h('table', { class: 'lines' },
    h('thead', {}, h('tr', {}, h('th', {}, 'Item'), !grouped && h('th', { class: 'num' }, 'Qty'), h('th', { class: 'num' }, 'Amount'))),
    h('tbody', {},
      items.map((i) =>
        h('tr', {},
          h('td', {}, i.label, i.qty > 1 ? h('div', { class: 'muted' }, `${formatMoney(i.unitPrice)} each`) : ''),
          !grouped && h('td', { class: 'num' }, String(i.qty)),
          h('td', { class: 'num' }, formatMoney(i.total)),
        ),
      ),
      h('tr', { class: 'total' }, h('td', {}, 'Total'), !grouped && h('td', {}), h('td', { class: 'num' }, formatMoney(total))),
    ),
  );
}

// ---------------- quote page ----------------

export interface QuotePageCallbacks {
  onDetailChange(detail: QuoteDetail): void;
  onShare(): void;
  onLogVisit(): void;
}

/** `image` is filled in asynchronously by the caller once rendered. */
export function quotePage(p: Property, q: SavedQuote, s: Settings, image: HTMLElement, cb: QuotePageCallbacks): HTMLElement {
  const footnote = quoteFootnote(q);
  const seg = (detail: QuoteDetail, label: string) =>
    h('button', { class: `seg${q.detail === detail ? ' active' : ''}`, onclick: () => cb.onDetailChange(detail) }, label);

  return h('div', { class: 'page-body' },
    h('div', { class: 'row space no-print' },
      h('div', { class: 'segmented' }, seg('zones', 'Zones only'), seg('full', 'Full detail')),
      h('button', { class: 'btn primary', onclick: cb.onShare }, 'Share PDF'),
    ),
    h('button', { class: 'btn wide no-print', onclick: cb.onLogVisit }, 'Log visit'),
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
      lineItemTable(q.lineItems, q.total, hidesQty(q)),
      h('p', { class: 'estimate' }, `Estimated time: ${fmtDays(q.workdays)}`),
      q.note && h('p', {}, q.note),
      footnote && h('p', { class: 'muted small' }, footnote),
      h('p', { class: 'muted small' }, `${DISCLAIMER} Valid until ${validUntil(q, s)}.`),
    ),
  );
}
