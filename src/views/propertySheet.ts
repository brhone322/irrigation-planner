// Property panel: the tab bar and whichever tab is open.

import type { Property, QuoteKind, SavedQuote } from '../core/model';
import type { Settings } from '../core/settings';
import { h } from '../dom';
import { areasTab } from './areasTab';
import { detailsTab, type DetailsTabCallbacks } from './detailsTab';
import { pinsTab, type PinsTabCallbacks } from './pinsTab';
import { quoteTab } from './quote';
import { summaryTab, zoningFor } from './summaryTab';
import { visitsTab } from './visitsTab';

export type Tab = 'summary' | 'areas' | 'pins' | 'quote' | 'visits' | 'details';

export interface PropertySheetCallbacks extends PinsTabCallbacks, DetailsTabCallbacks {
  onTab(tab: Tab): void;
  onCreateQuote(kind: QuoteKind, note: string): void;
  onOpenQuote(q: SavedQuote): void;
  onShareParts(text: string): void;
}

export interface PropertySheetData {
  tab: Tab;
  selectedId: string | undefined;
  settings: Settings;
}

export function propertySheet(p: Property, data: PropertySheetData, cb: PropertySheetCallbacks): HTMLElement {
  const { tab, selectedId, settings } = data;
  const tabs: [Tab, string][] = [
    ['summary', 'Summary'],
    ['areas', `Areas (${p.areas.length})`],
    ['pins', `Pins (${p.pins.length})`],
    ['quote', 'Quote'],
    ['visits', 'Visits'],
    ['details', 'Details'],
  ];
  const tabBar = h('nav', { class: 'tabs' },
    tabs.map(([t, label]) =>
      h('button', { class: `tab${tab === t ? ' active' : ''}`, onclick: () => cb.onTab(t) }, label),
    ),
  );
  const body = h('div', { class: 'sheet-body' });
  if (tab === 'summary') body.append(summaryTab(p, zoningFor(p, settings)));
  if (tab === 'areas') body.append(areasTab(p, selectedId, cb));
  if (tab === 'pins') body.append(pinsTab(p, selectedId, settings.repairTasks, cb));
  if (tab === 'quote') {
    body.append(quoteTab(p, settings, zoningFor(p, settings).totalZones, {
      onDraftChange() {
        cb.save();
        cb.rerender();
      },
      onSwitchKind: () => cb.rerender(),
      onCreate: (kind, note) => cb.onCreateQuote(kind, note),
      onOpen: (q) => cb.onOpenQuote(q),
      onShareParts: (text) => cb.onShareParts(text),
      onDelete(q) {
        p.quotes = p.quotes.filter((x) => x.id !== q.id);
        cb.save();
        cb.rerender();
      },
    }));
  }
  if (tab === 'visits') body.append(visitsTab(p, cb));
  if (tab === 'details') body.append(detailsTab(p, cb));
  return h('div', { class: 'sheet-inner' }, tabBar, body);
}
