// Repair form on the Quote tab: the task list (from problem pins plus any added
// here), quantity steppers, parts, and his totals.

import type { PartTypeId } from '../core/catalog';
import type { Property, RepairDraft } from '../core/model';
import { formatMoney } from '../core/pricing';
import { draftTasks, orphanedPinTasks, priceTask, repairQuote, setDraftQty, type DraftTask, type RepairPart } from '../core/repairs';
import type { Settings } from '../core/settings';
import { h } from '../dom';

export interface RepairFormCallbacks {
  onDraftChange(): void; // save + re-render
  onCreate(note: string): void;
}

/** Half-typed notes by property id, so changing a quantity doesn't wipe them. */
const notes = new Map<string, string>();

export function repairSection(p: Property, s: Settings, cb: RepairFormCallbacks): HTMLElement {
  const tasks = draftTasks(p.pins, p.repairDraft, s);
  const q = repairQuote(tasks, s, p.repairDraft?.optionOverrides);
  const orphaned = orphanedPinTasks(p.pins, s);
  // Only created once he changes something.
  const draft = (): RepairDraft => (p.repairDraft ??= {});
  const setQty = (t: Pick<DraftTask, 'templateId' | 'fromPins'>, qty: number) => {
    setDraftQty(draft(), t.templateId, qty, t.fromPins);
    cb.onDraftChange();
  };

  const note = h('textarea', {
    rows: 2, placeholder: 'Optional note for the customer',
    oninput: () => notes.set(p.id, note.value),
  }, notes.get(p.id) ?? '');

  return h('div', {},
    h('h3', {}, 'Repair tasks'),
    orphaned > 0 && h('p', { class: 'warn' }, '⚠ Some pin tasks were deleted in Settings and are not included.'),
    tasks.length === 0 && h('p', { class: 'muted' }, 'No tasks yet. Add them here, or on a problem-spot pin.'),
    tasks.map((t) => taskRow(t, s, p.repairDraft, setQty)),
    addTaskRow(s, (templateId) => {
      const t = tasks.find((x) => x.templateId === templateId);
      setQty({ templateId, fromPins: t?.fromPins ?? 0 }, (t?.qty ?? 0) + 1);
    }),
    q.parts.length > 0 && h('div', {},
      h('div', { class: 'part-group' }, 'Parts (only you see these)'),
      q.parts.map((part) => partRow(part, s, draft, cb.onDraftChange)),
    ),
    h('table', { class: 'lines' },
      h('tbody', {},
        h('tr', {}, h('td', {}, 'Service call'), h('td', { class: 'num' }, formatMoney(q.serviceCall))),
        h('tr', {}, h('td', {}, 'Tasks'), h('td', { class: 'num' }, formatMoney(q.total - q.serviceCall))),
        h('tr', { class: 'total' }, h('td', {}, 'Total'), h('td', { class: 'num' }, formatMoney(q.total))),
      ),
    ),
    h('p', { class: 'muted' }, `Parts cost before markup: ${formatMoney(q.partsCost)} · Labor: ${q.laborHours} hours`),
    h('p', { class: 'estimate' }, `Estimated time: ${q.workdays} workday${q.workdays === 1 ? '' : 's'}`),
    h('label', { class: 'field' }, h('span', {}, 'Note on quote'), note),
    h('button', {
      class: 'btn primary wide',
      disabled: q.tasks.length === 0,
      onclick: () => {
        notes.delete(p.id);
        cb.onCreate(note.value.trim());
      },
    }, 'Create quote'),
  );
}

function taskRow(
  t: DraftTask,
  s: Settings,
  draft: RepairDraft | undefined,
  setQty: (t: DraftTask, qty: number) => void,
): HTMLElement {
  const template = s.repairTasks.find((x) => x.id === t.templateId)!;
  const each = priceTask(template, s, draft?.optionOverrides).price;
  const qty = h('input', {
    type: 'number', inputmode: 'numeric', min: 0, step: 1, value: t.qty,
    'aria-label': `${t.name} quantity`,
    onchange: () => {
      const v = parseInt(qty.value, 10);
      if (!(v >= 0)) {
        qty.value = String(t.qty);
        return;
      }
      setQty(t, v);
    },
  });
  return h('div', { class: 'part' },
    h('div', { class: 'row space' }, h('span', { class: 'grow' }, t.name), h('strong', {}, formatMoney(each * t.qty))),
    h('div', { class: 'row space' },
      h('div', { class: 'stepper' },
        h('button', { class: 'btn', 'aria-label': `One less: ${t.name}`, onclick: () => setQty(t, t.qty - 1) }, '−'),
        qty,
        h('button', { class: 'btn', 'aria-label': `One more: ${t.name}`, onclick: () => setQty(t, t.qty + 1) }, '+'),
      ),
      h('span', { class: 'muted' }, `${formatMoney(each)} each`),
    ),
    t.fromPins > 0 && h('div', { class: 'row space' },
      h('span', { class: 'muted' }, `${t.fromPins} from problem pins`),
      t.qty !== t.fromPins && h('button', { class: 'btn small', onclick: () => setQty(t, t.fromPins) }, 'Reset to pins'),
    ),
  );
}

function addTaskRow(s: Settings, onAdd: (templateId: string) => void): HTMLElement | false {
  if (s.repairTasks.length === 0) {
    return h('p', { class: 'muted' }, 'No repair tasks set up. Add some under Settings → Repair tasks.');
  }
  const select = h('select', { class: 'grow', 'aria-label': 'Repair task to add' },
    s.repairTasks.map((t) => h('option', { value: t.id }, t.name)));
  return h('div', { class: 'part' },
    h('div', { class: 'row' }, select, h('button', { class: 'btn', onclick: () => onAdd(select.value) }, 'Add task')),
  );
}

/** One part type across all tasks, with an option picker when there is a choice. */
function partRow(part: RepairPart, s: Settings, draft: () => RepairDraft, onChange: () => void): HTMLElement {
  const type = s.catalog[part.partTypeId];
  const select = h('select', {
    class: 'grow',
    'aria-label': `${type.label} option`,
    value: part.optionId,
    onchange: () => {
      const overrides: Partial<Record<PartTypeId, string>> = (draft().optionOverrides ??= {});
      if (select.value === type.defaultOptionId) delete overrides[part.partTypeId];
      else overrides[part.partTypeId] = select.value;
      onChange();
    },
  }, type.options.map((o) => h('option', { value: o.id }, o.name)));

  return h('div', { class: 'part' },
    h('div', { class: 'row space' },
      h('span', { class: 'grow' }, `${type.label}: ${part.qty}${part.unit === 'ft' ? ' ft' : ''}`),
      h('strong', {}, formatMoney(part.cost)),
    ),
    h('div', { class: 'row' }, type.options.length > 1 ? select : h('span', { class: 'grow muted' }, part.name)),
  );
}
