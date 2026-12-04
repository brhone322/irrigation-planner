// Visits tab: log a visit, then the history, newest first, with edit and delete.

import { VISIT_TYPES, newId, type Property, type Visit, type VisitType } from '../core/model';
import { formatVisitDate, localDate, visitsNewestFirst } from '../core/visits';
import { h, toast } from '../dom';
import { field, type EditCallbacks } from './common';

interface Draft {
  /** Unset on a new visit until he picks one, so it stays "today". */
  date?: string;
  type: VisitType;
  notes: string;
}

// Half-typed forms, kept so that collapsing the panel or switching tabs to look
// at the map doesn't throw the typing away. In memory only.
const addDrafts = new Map<string, Draft>(); // by property id
const editDrafts = new Map<string, Draft>(); // by visit id; present = being edited

function formFields(draft: Draft): HTMLElement[] {
  return [
    h('div', { class: 'fields two' },
      field('Date', h('input', {
        type: 'date', value: draft.date ?? localDate(),
        onchange: (e: Event) => { draft.date = (e.target as HTMLInputElement).value; },
      })),
      field('Type', h('select', {
        value: draft.type,
        onchange: (e: Event) => { draft.type = (e.target as HTMLSelectElement).value as VisitType; },
      }, VISIT_TYPES.map((t) => h('option', { value: t.type }, t.label)))),
    ),
    field('Notes', h('textarea', {
      rows: 3, placeholder: 'What was done, parts used, what to check next time',
      oninput: (e: Event) => { draft.notes = (e.target as HTMLTextAreaElement).value; },
    }, draft.notes)),
  ];
}

/** The draft as visit fields, or null (with a message) if the date was cleared. */
function readDraft(draft: Draft): Pick<Visit, 'date' | 'type' | 'notes'> | null {
  const date = draft.date ?? localDate();
  if (!date) {
    toast('Pick a date for the visit');
    return null;
  }
  return { date, type: draft.type, notes: draft.notes.trim() };
}

export function visitsTab(p: Property, cb: EditCallbacks): HTMLElement {
  const draft = addDrafts.get(p.id) ?? { type: 'repair', notes: '' };
  addDrafts.set(p.id, draft);

  const add = () => {
    const values = readDraft(draft);
    if (!values) return;
    p.visits.push({ id: newId(), ...values });
    addDrafts.delete(p.id);
    cb.save();
    cb.rerender();
  };

  return h('div', {},
    h('h3', {}, 'Log a visit'),
    ...formFields(draft),
    h('button', { class: 'btn primary wide', onclick: add }, 'Add visit'),
    h('h3', {}, 'History'),
    p.visits.length === 0 && h('p', { class: 'muted' }, 'No visits logged yet.'),
    visitsNewestFirst(p.visits).map((v) => {
      const editing = editDrafts.get(v.id);
      return editing ? editCard(v, editing, cb) : visitCard(p, v, cb);
    }),
  );
}

function visitCard(p: Property, v: Visit, cb: EditCallbacks): HTMLElement {
  const label = VISIT_TYPES.find((t) => t.type === v.type)?.label ?? 'Other';
  return h('div', { class: 'card' },
    h('strong', {}, `${formatVisitDate(v.date)} · ${label}`),
    v.notes && h('div', { class: 'visit-notes' }, v.notes),
    h('div', { class: 'row' },
      h('button', {
        class: 'btn',
        onclick: () => {
          editDrafts.set(v.id, { date: v.date, type: v.type, notes: v.notes });
          cb.rerender();
        },
      }, 'Edit'),
      h('button', {
        class: 'btn danger',
        onclick: () => {
          if (!confirm(`Delete the ${formatVisitDate(v.date)} visit?`)) return;
          p.visits = p.visits.filter((x) => x.id !== v.id);
          cb.save();
          cb.rerender();
        },
      }, 'Delete'),
    ),
  );
}

function editCard(v: Visit, draft: Draft, cb: EditCallbacks): HTMLElement {
  const close = () => {
    editDrafts.delete(v.id);
    cb.rerender();
  };
  return h('div', { class: 'card selected' },
    ...formFields(draft),
    h('div', { class: 'row' },
      h('button', {
        class: 'btn primary',
        onclick: () => {
          const values = readDraft(draft);
          if (!values) return;
          Object.assign(v, values);
          cb.save();
          close();
        },
      }, 'Save'),
      h('button', { class: 'btn', onclick: close }, 'Cancel'),
    ),
  );
}
