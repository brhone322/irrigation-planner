// Parts catalog page: his options per part type, with cost and the default.
// Every change saves immediately.

import { PART_TYPE_IDS, removeOption, type Catalog, type PartOption, type PartType } from '../core/catalog';
import { newId } from '../core/model';
import { h } from '../dom';

export function catalogPage(catalog: Catalog, onChange: () => void): HTMLElement {
  return h('div', { class: 'page-body' },
    h('p', { class: 'muted' }, 'Your cost for each part (placeholders to start). The selected option is the default on new estimates; quotes already saved keep their prices.'),
    PART_TYPE_IDS.map((id) => typeSection(catalog[id], onChange)),
  );
}

/** One part type. Redraws only itself, so the page doesn't jump. */
function typeSection(type: PartType, onChange: () => void): HTMLElement {
  const section = h('section', { class: 'settings-section' });
  const draw = () => section.replaceChildren(
    h('h3', {}, `${type.label} (cost ${type.unit === 'ft' ? 'per ft' : 'each'})`),
    ...type.options.map((o) => optionRow(type, o, onChange, draw)),
    h('button', {
      class: 'btn small',
      onclick: () => {
        const option: PartOption = { id: newId(), name: 'New option', cost: 0 };
        if (type.id === 'wire') option.conductors = 5;
        type.options.push(option);
        onChange();
        draw();
      },
    }, 'Add option'),
  );
  draw();
  return section;
}

function optionRow(type: PartType, o: PartOption, onChange: () => void, redraw: () => void): HTMLElement {
  const name = h('input', {
    type: 'text', value: o.name,
    onchange: () => {
      if (!name.value.trim()) {
        name.value = o.name;
        return;
      }
      o.name = name.value.trim();
      onChange();
    },
  });
  const cost = h('input', {
    type: 'number', inputmode: 'decimal', min: 0, step: '0.01', value: (o.cost / 100).toFixed(2),
    onchange: () => {
      const n = parseFloat(cost.value);
      if (!Number.isFinite(n) || n < 0) {
        cost.value = (o.cost / 100).toFixed(2);
        return;
      }
      o.cost = Math.round(n * 100);
      onChange();
    },
  });
  const conductors = h('input', {
    type: 'number', inputmode: 'numeric', min: 1, step: 1, value: o.conductors ?? '',
    onchange: () => {
      const n = parseInt(conductors.value, 10);
      if (!(n > 0)) {
        conductors.value = String(o.conductors ?? '');
        return;
      }
      o.conductors = n;
      onChange();
    },
  });
  const field = (text: string, el: HTMLElement) => h('label', { class: 'field' }, h('span', {}, text), el);

  return h('div', { class: 'card' },
    field('Name', name),
    h('div', { class: 'fields two' },
      field('Cost ($)', cost),
      type.id === 'wire' && field('Conductors', conductors),
    ),
    h('div', { class: 'row space' },
      h('label', { class: 'check' },
        h('input', {
          type: 'radio', name: `default-${type.id}`, checked: type.defaultOptionId === o.id,
          onchange: () => {
            type.defaultOptionId = o.id;
            onChange();
          },
        }),
        'Default',
      ),
      h('button', {
        class: 'btn small danger',
        disabled: type.options.length <= 1,
        onclick: () => {
          if (!confirm(`Delete "${o.name}"?`) || !removeOption(type, o.id)) return;
          onChange();
          redraw();
        },
      }, 'Delete'),
    ),
  );
}
