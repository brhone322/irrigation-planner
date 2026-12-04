// Settings screen: his business info, prices, labor and zone rules.
// Every field saves as soon as it changes.

import type { HeadType, Settings } from '../core/settings';
import { DEFAULT_SETTINGS, HEAD_TYPES } from '../core/settings';
import { h } from '../dom';

type Kind = 'money' | 'number' | 'text' | 'tel' | 'select';

interface FieldDef {
  label: string;
  kind: Kind;
  get(s: Settings): number | string;
  set(s: Settings, v: number | string): void;
  hint?: string;
  /** Choices for a 'select' field, as [value, label]. */
  options?: [string, string][];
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

const estimating = (label: string, key: keyof Settings['estimating'], kind: Kind = 'number'): FieldDef => ({
  label, kind, get: (s) => s.estimating[key], set: (s, v) => (s.estimating[key] = v as number),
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
    title: 'Pricing',
    fields: [
      {
        label: 'Pricing mode', kind: 'select',
        options: [['costPlus', 'Cost-plus (labor + parts)'], ['perZone', 'Flat per zone']],
        get: (s) => s.pricingMode, set: (s, v) => (s.pricingMode = v as Settings['pricingMode']),
      },
    ],
  },
  {
    title: 'Estimating rules',
    note: 'Used by cost-plus pricing; the labor rate and markup also price repairs. Part costs are in the parts catalog.',
    fields: [
      estimating('Spray head spacing (ft)', 'sprayHeadSpacingFt'),
      estimating('Rotor head spacing (ft)', 'rotorHeadSpacingFt'),
      estimating('Drip tubing per sq ft of bed (ft)', 'dripTubingFtPerSqft'),
      estimating('Fittings per head', 'fittingsPerHead'),
      estimating('Mainline routing factor (×)', 'mainlineFactor'),
      estimating('Mainline fallback (ft)', 'mainlineFallbackFt'),
      estimating('Wire routing factor (×)', 'wireFactor'),
      estimating('Wire fallback (ft)', 'wireFallbackFt'),
      estimating('Spare wire conductors', 'spareConductors'),
      estimating('Valves per valve box', 'valvesPerBox'),
      estimating('Labor rate (per hour)', 'laborRate', 'money'),
      estimating('Hours per head', 'hoursPerHead'),
      estimating('Hours per 100 ft of trench', 'hoursPer100FtTrench'),
      estimating('Hours per valve', 'hoursPerValve'),
      estimating('Setup hours per job', 'setupHours'),
      estimating('Parts markup (%)', 'markupPercent'),
    ],
  },
  {
    title: 'Install prices',
    note: 'Used by flat-per-zone pricing (per zone includes heads, pipe, valve and labor). The permit price applies to both modes.',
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
    note: 'The service call is added once to every repair quote. Task prices come from Repair tasks.',
    fields: [price('Service call', 'serviceCall')],
  },
  {
    title: 'Labor',
    fields: [
      labor('Hours per zone', 'hoursPerZone', 'Flat-per-zone: crew-hours to install one zone'),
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
    if (f.kind === 'select') {
      const select = h('select', {
        value: raw,
        onchange: () => {
          f.set(settings, select.value);
          onChange();
        },
      }, f.options!.map(([value, text]) => h('option', { value }, text)));
      return [h('label', { class: 'field' }, h('span', {}, f.label), select)];
    }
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
    h('div', { class: 'row' },
      h('a', { class: 'btn', href: '#/settings/catalog' }, 'Parts catalog ›'),
      h('a', { class: 'btn', href: '#/settings/repairs' }, 'Repair tasks ›'),
    ),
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
        if (confirm('Reset every setting, including the parts catalog and repair tasks, to the placeholder defaults?')) onReset();
      },
    }, 'Reset to defaults'),
  );
}

export function defaultSettingsCopy(): Settings {
  return structuredClone(DEFAULT_SETTINGS);
}
