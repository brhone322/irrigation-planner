// Cost-plus part of the Quote tab: the parts list with editable quantities and
// options, custom lines, group prices and "Share parts list".

import type { PartGroup, PartTypeId } from '../core/catalog';
import { estimateQuote, partsListText, type Estimate, type EstimateLine } from '../core/estimate';
import { newId, type Property, type QuoteDraft } from '../core/model';
import { formatMoney } from '../core/pricing';
import type { Settings } from '../core/settings';
import { h, toast } from '../dom';

export interface EstimateCallbacks {
  onDraftChange(): void; // save + re-render
  onShareParts(text: string): void;
}

const GROUPS: [PartGroup, string][] = [['materials', 'Materials'], ['equipment', 'Equipment']];

export function estimateSection(
  p: Property,
  draft: QuoteDraft,
  s: Settings,
  cb: EstimateCallbacks,
): { body: HTMLElement; empty: boolean } {
  const e = estimateQuote(p, draft, s);
  const body = h('div', {},
    h('h3', {}, 'Estimate'),
    e.notes.map((n) => h('p', { class: n.warning ? 'warn' : 'muted' }, n.warning ? `⚠ ${n.text}` : n.text)),
    GROUPS.map(([group, title]) => groupLines(group, title, e, draft, s, cb)),
    customLineForm(draft, cb),
    totals(e, s),
    h('button', {
      class: 'btn wide',
      onclick: () => cb.onShareParts(partsListText(e, p.customerName, p.address)),
    }, 'Share parts list'),
  );
  return { body, empty: e.total === 0 };
}

function groupLines(
  group: PartGroup,
  title: string,
  e: Estimate,
  draft: QuoteDraft,
  s: Settings,
  cb: EstimateCallbacks,
): HTMLElement | false {
  const lines = e.lines.filter((l) => l.group === group);
  const custom = e.customLines.filter((c) => c.group === group);
  if (!lines.length && !custom.length) return false;
  return h('div', {},
    h('div', { class: 'part-group' }, title),
    lines.map((l) => partRow(l, draft, s, cb)),
    custom.map((c) =>
      h('div', { class: 'part' },
        h('div', { class: 'row space' }, h('span', { class: 'grow' }, c.label), h('strong', {}, formatMoney(c.cost))),
        h('div', { class: 'row space' },
          h('span', { class: 'muted' }, `${c.qty} × ${formatMoney(c.unitCost)}`),
          h('button', {
            class: 'btn small danger',
            onclick: () => {
              draft.customLines = draft.customLines?.filter((x) => x.id !== c.id);
              cb.onDraftChange();
            },
          }, 'Remove'),
        ),
      ),
    ),
  );
}

function partRow(l: EstimateLine, draft: QuoteDraft, s: Settings, cb: EstimateCallbacks): HTMLElement {
  const type = s.catalog[l.partTypeId];
  const qty = h('input', {
    type: 'number', inputmode: 'decimal', min: 0, step: 'any', value: l.qty,
    'aria-label': `${type.label} quantity`,
    onchange: () => {
      const v = parseFloat(qty.value);
      if (!Number.isFinite(v) || v < 0) {
        qty.value = String(l.qty);
        return;
      }
      (draft.qtyOverrides ??= {})[l.partTypeId] = v;
      cb.onDraftChange();
    },
  });
  return h('div', { class: 'part' },
    h('div', { class: 'row space' },
      h('span', { class: 'grow' }, type.label, l.edited && h('span', { class: 'badge' }, 'edited')),
      h('strong', {}, formatMoney(l.cost)),
    ),
    h('div', { class: 'row' },
      qty,
      h('span', { class: 'muted' }, l.unit === 'ft' ? 'ft' : '×'),
      type.options.length > 1
        ? optionPicker(l.partTypeId, l.optionId, draft, s, cb)
        : h('span', { class: 'grow muted' }, l.name),
    ),
    h('div', { class: 'row space' },
      h('span', { class: 'muted' }, `${formatMoney(l.unitCost)} ${l.unit === 'ft' ? 'per ft' : 'each'}`),
      l.edited && h('button', {
        class: 'btn small',
        onclick: () => {
          delete draft.qtyOverrides?.[l.partTypeId];
          cb.onDraftChange();
        },
      }, 'Reset to estimate'),
    ),
  );
}

function optionPicker(id: PartTypeId, selected: string, draft: QuoteDraft, s: Settings, cb: EstimateCallbacks): HTMLElement {
  const type = s.catalog[id];
  // Wire is sized to the zone count unless he picks one, so it also offers "Auto".
  const auto = id === 'wire';
  const picked = type.options.some((o) => o.id === draft.optionOverrides?.[id]);
  const selectedName = type.options.find((o) => o.id === selected)?.name;
  const select = h('select', {
    class: 'grow',
    'aria-label': `${type.label} option`,
    value: auto && !picked ? '' : selected,
    onchange: () => {
      const v = select.value;
      const overrides = (draft.optionOverrides ??= {});
      if (id === 'controller') draft.controller = v === 'smart' ? 'smart' : 'basic';
      if (v === '' || (!auto && v === type.defaultOptionId)) delete overrides[id];
      else overrides[id] = v;
      cb.onDraftChange();
    },
  },
    auto && h('option', { value: '' }, picked ? 'Auto size' : `Auto: ${selectedName}`),
    type.options.map((o) => h('option', { value: o.id }, o.name)),
  );
  return select;
}

function customLineForm(draft: QuoteDraft, cb: EstimateCallbacks): HTMLElement {
  const label = h('input', { type: 'text', placeholder: 'e.g. Sleeve under driveway' });
  const qty = h('input', { type: 'number', inputmode: 'decimal', min: 0, step: 'any', value: 1 });
  const cost = h('input', { type: 'number', inputmode: 'decimal', min: 0, step: '0.01', placeholder: '0.00' });
  const group = h('select', {}, GROUPS.map(([value, title]) => h('option', { value }, title)));
  const field = (text: string, el: HTMLElement) => h('label', { class: 'field' }, h('span', {}, text), el);
  return h('details', { class: 'custom-line' },
    h('summary', { class: 'btn' }, 'Add custom line'),
    field('Description', label),
    h('div', { class: 'fields two' }, field('Qty', qty), field('Your cost each ($)', cost)),
    field('Group', group),
    h('button', {
      class: 'btn',
      onclick: () => {
        const n = parseFloat(qty.value);
        const c = parseFloat(cost.value);
        if (!label.value.trim() || !(n > 0) || !(c >= 0)) return toast('Enter a description, quantity and cost');
        (draft.customLines ??= []).push({
          id: newId(), label: label.value.trim(), qty: n, unitCost: Math.round(c * 100), group: group.value as PartGroup,
        });
        cb.onDraftChange();
      },
    }, 'Add'),
  );
}

function totals(e: Estimate, s: Settings): HTMLElement {
  const row = (label: string, cents: number) =>
    h('tr', {}, h('td', {}, label), h('td', { class: 'num' }, formatMoney(cents)));
  return h('div', {},
    h('table', { class: 'lines' },
      h('tbody', {},
        row(`Materials (+${s.estimating.markupPercent}% markup)`, e.materialsPrice),
        row(`Equipment (+${s.estimating.markupPercent}% markup)`, e.equipmentPrice),
        row(`Labor (${e.laborHours} h × ${formatMoney(s.estimating.laborRate)})`, e.laborPrice),
        e.permitPrice > 0 && row('Permit', e.permitPrice),
        h('tr', { class: 'total' }, h('td', {}, 'Total'), h('td', { class: 'num' }, formatMoney(e.total))),
      ),
    ),
    h('p', { class: 'muted' }, `Parts cost before markup: ${formatMoney(e.partsCost)}`),
    h('p', { class: 'estimate' }, `Estimated time: ${e.workdays} workday${e.workdays === 1 ? '' : 's'}`),
  );
}
