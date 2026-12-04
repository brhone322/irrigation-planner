// Repair tasks page: the templates repair quotes are built from. Each is a name,
// labor hours and parts from the catalog. Every change saves immediately.

import { PART_TYPE_IDS, type Catalog, type PartTypeId } from '../core/catalog';
import { newId } from '../core/model';
import { formatMoney } from '../core/pricing';
import { priceTask, type RepairTaskTemplate } from '../core/repairs';
import type { Settings } from '../core/settings';
import { h } from '../dom';

export function repairTasksPage(s: Settings, onChange: () => void): HTMLElement {
  const list = h('div', {});
  const draw = () => list.replaceChildren(...s.repairTasks.map((t) => taskCard(t, s, onChange, () => {
    s.repairTasks = s.repairTasks.filter((x) => x.id !== t.id);
    onChange();
    draw();
  })));
  draw();

  return h('div', { class: 'page-body' },
    h('p', { class: 'muted' },
      'Prices follow your parts catalog, markup and labor rate. These start as placeholders; quotes already saved keep their prices.'),
    list,
    h('button', {
      class: 'btn',
      onclick: () => {
        s.repairTasks.push({ id: newId(), name: 'New task', parts: [], laborHours: 0.5 });
        onChange();
        draw();
      },
    }, 'Add task'),
  );
}

/** One template. Redraws only itself, so the page doesn't jump. */
function taskCard(t: RepairTaskTemplate, s: Settings, onChange: () => void, onDelete: () => void): HTMLElement {
  const section = h('section', { class: 'settings-section' });
  const price = h('p', { class: 'muted' });
  const showPrice = () => { price.textContent = `Price each: ${formatMoney(priceTask(t, s).price)}`; };
  const changed = () => {
    onChange();
    showPrice();
  };

  const draw = () => {
    const name = h('input', {
      type: 'text', value: t.name,
      onchange: () => {
        if (!name.value.trim()) {
          name.value = t.name;
          return;
        }
        t.name = name.value.trim();
        changed();
      },
    });
    const hours = numberInput(t.laborHours, (n) => {
      t.laborHours = n;
      changed();
    });
    showPrice();
    section.replaceChildren(
      h('label', { class: 'field' }, h('span', {}, 'Task name'), name),
      h('label', { class: 'field' }, h('span', {}, 'Labor hours'), hours),
      ...t.parts.map((part, i) => partRow(part, s.catalog, changed, () => {
        t.parts.splice(i, 1);
        onChange();
        draw();
      })),
      price,
      h('div', { class: 'row space' },
        h('button', {
          class: 'btn small',
          onclick: () => {
            t.parts.push({ partTypeId: PART_TYPE_IDS[0], qty: 1 });
            onChange();
            draw();
          },
        }, 'Add part'),
        h('button', {
          class: 'btn small danger',
          onclick: () => confirm(`Delete "${t.name}"?`) && onDelete(),
        }, 'Delete task'),
      ),
    );
  };
  draw();
  return section;
}

function partRow(
  part: RepairTaskTemplate['parts'][number],
  catalog: Catalog,
  onChange: () => void,
  onRemove: () => void,
): HTMLElement {
  const unit = h('span', { class: 'muted' });
  const showUnit = () => { unit.textContent = catalog[part.partTypeId].unit === 'ft' ? 'ft' : '×'; };
  showUnit();
  const type = h('select', {
    class: 'grow',
    'aria-label': 'Part',
    value: part.partTypeId,
    onchange: () => {
      part.partTypeId = type.value as PartTypeId;
      showUnit();
      onChange();
    },
  }, PART_TYPE_IDS.map((id) => h('option', { value: id }, catalog[id].label)));
  const qty = numberInput(part.qty, (n) => {
    part.qty = n;
    onChange();
  });
  qty.setAttribute('aria-label', 'Part quantity');

  return h('div', { class: 'part' },
    h('div', { class: 'row' },
      type, qty, unit,
      h('button', { class: 'btn small danger', 'aria-label': 'Remove part', onclick: onRemove }, '✕'),
    ),
  );
}

/** A non-negative number; anything else reverts to the last good value. */
function numberInput(value: number, onValue: (n: number) => void): HTMLInputElement {
  let last = value;
  const el = h('input', {
    type: 'number', inputmode: 'decimal', min: 0, step: 'any', value,
    onchange: () => {
      const n = parseFloat(el.value);
      if (!Number.isFinite(n) || n < 0) {
        el.value = String(last);
        return;
      }
      last = n;
      onValue(n);
    },
  });
  return el;
}
