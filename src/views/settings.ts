// Settings screen: his business info, prices, labor and zone rules.
// Every field saves as soon as it changes.

import type { HeadType, Settings } from '../core/settings';
import { DEFAULT_SETTINGS, HEAD_TYPES } from '../core/settings';
import { h } from '../dom';

type Kind = 'money' | 'number' | 'text' | 'tel';

interface FieldDef {
  label: string;
  kind: Kind;
  get(s: Settings): number | string;
  set(s: Settings, v: number | string): void;
  hint?: string;
  /** Help line under the field, shown only while `when` is true. */
  note?: { when(s: Settings): boolean; text: string; href: string };
}

const price = (label: string, key: keyof Settings['prices']): FieldDef => ({
  label, kind: 'money', get: (s) => s.prices[key], set: (s, v) => (s.prices[key] = v as number),
});
const labor = (label: string, key: keyof Settings['labor'], hint?: string): FieldDef => ({
  label, kind: 'number', hint, get: (s) => s.labor[key], set: (s, v) => (s.labor[key] = v as number),
});
const rule = (head: HeadType, key: 'sqftPerZone' | 'gpmPerZone', label: string): FieldDef => ({
  label, kind: 'number', get: (s) => s.zoneRules[head][key], set: (s, v) => (s.zoneRules[head][key] = v as number),
});

const SECTIONS: { title: string; note?: string; fields: FieldDef[] }[] = [
  {
    title: 'Business',
    fields: [
      { label: 'Business name', kind: 'text', get: (s) => s.businessName, set: (s, v) => (s.businessName = String(v)) },
      { label: 'Phone (shown on quotes)', kind: 'tel', get: (s) => s.businessPhone, set: (s, v) => (s.businessPhone = String(v)) },
      { label: 'Quotes valid for (days)', kind: 'number', get: (s) => s.quoteValidDays, set: (s, v) => (s.quoteValidDays = v as number) },
      {
        label: 'Imagery API key (optional)', kind: 'text',
        get: (s) => s.imageryApiKey, set: (s, v) => (s.imageryApiKey = String(v).trim()),
        note: {
          when: (s) => !s.imageryApiKey,
          text: 'A free Esri key is recommended for business use',
          href: 'https://location.arcgis.com/',
        },
      },
    ],
  },
  {
    title: 'Install prices',
    note: 'Per zone includes heads, pipe, valve and labor.',
    fields: [
      price('Per zone', 'perZone'),
      price('Controller, basic', 'controllerBasic'),
      price('Controller, Wi-Fi smart', 'controllerSmart'),
      price('Backflow preventer', 'backflow'),
      price('Rain sensor', 'rainSensor'),
      price('Permit', 'permit'),
    ],
  },
  {
    title: 'Repair prices',
    fields: [price('Service call', 'serviceCall'), price('Head replacement (each)', 'headReplacement'), price('Valve rebuild (each)', 'valveRebuild')],
  },
  {
    title: 'Labor',
    fields: [
      labor('Hours per zone', 'hoursPerZone', 'Total crew-hours to install one zone'),
      labor('Crew size', 'crewSize'),
      labor('Hours per workday', 'hoursPerDay'),
    ],
  },
  {
    title: 'Zone rules',
    note: 'How much area one zone covers at full flow, and the flow it needs. Used for suggested zone counts.',
    fields: HEAD_TYPES.flatMap((t) => {
      const name = t[0].toUpperCase() + t.slice(1);
      return [rule(t, 'sqftPerZone', `${name}: sq ft per zone`), rule(t, 'gpmPerZone', `${name}: GPM per zone`)];
    }),
  },
];

export function settingsPage(settings: Settings, onChange: () => void, onReset: () => void, backup: HTMLElement): HTMLElement {
  const input = (f: FieldDef): HTMLElement[] => {
    const raw = f.get(settings);
    const el = h('input', {
      type: f.kind === 'money' || f.kind === 'number' ? 'number' : f.kind,
      inputmode: f.kind === 'money' || f.kind === 'number' ? 'decimal' : undefined,
      step: f.kind === 'money' ? '0.01' : 'any',
      min: f.kind === 'money' || f.kind === 'number' ? 0 : undefined,
      value: f.kind === 'money' ? ((raw as number) / 100).toFixed(2) : raw,
      onchange: () => {
        if (f.kind === 'text' || f.kind === 'tel') {
          f.set(settings, el.value);
        } else {
          const n = parseFloat(el.value);
          if (!Number.isFinite(n) || n < 0) {
            el.value = f.kind === 'money' ? ((f.get(settings) as number) / 100).toFixed(2) : String(f.get(settings));
            return;
          }
          f.set(settings, f.kind === 'money' ? Math.round(n * 100) : n);
        }
        onChange();
      },
    });
    const label = h('label', { class: 'field' }, h('span', {}, f.label, f.hint ? h('small', {}, ` · ${f.hint}`) : ''), f.kind === 'money' ? h('div', { class: 'money' }, '$', el) : el);
    if (!f.note) return [label];
    const note = f.note;
    const noteEl = h('p', { class: 'muted' }, note.text, ' ', h('a', { href: note.href, target: '_blank', rel: 'noopener' }, 'location.arcgis.com'));
    noteEl.hidden = !note.when(settings);
    // Registered after the save handler above, so `settings` is already updated.
    el.addEventListener('change', () => { noteEl.hidden = !note.when(settings); });
    return [label, noteEl];
  };

  return h('div', { class: 'page-body' },
    h('p', { class: 'muted' }, 'These start as placeholder numbers. Replace them with your own; quotes already sent keep their prices.'),
    SECTIONS.map((sec) =>
      h('section', { class: 'settings-section' },
        h('h3', {}, sec.title),
        sec.note && h('p', { class: 'muted' }, sec.note),
        sec.fields.flatMap(input),
      ),
    ),
    backup,
    h('button', {
      class: 'btn danger',
      onclick: () => {
        if (confirm('Reset every setting to the placeholder defaults?')) onReset();
      },
    }, 'Reset to defaults'),
  );
}

export function defaultSettingsCopy(): Settings {
  return structuredClone(DEFAULT_SETTINGS);
}
