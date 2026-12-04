// App controller: holds UI state, renders the top bar, floating tools and
// bottom sheet, and wires map events to the data model.
//
// Routing is by URL hash so the phone's back gesture works:
//   #/                 property list + address search
//   #/settings         rates and business info
//   #/p/<id>           one property
//   #/p/<id>/q/<qid>   one saved quote (full-screen page)

import './style.css';
import type { LatLng } from './core/geo';
import { polygonAreaSqft } from './core/geo';
import type { Area, Pin, PinKind, Property, SavedQuote, Surface } from './core/model';
import { HEAD_COLORS, HEAD_LABELS, newId, newProperty, PIN_KINDS, pinKindInfo, propertyTitle, quoteNumber } from './core/model';
import { installQuote } from './core/pricing';
import type { HeadType, Settings } from './core/settings';
import { HEAD_TYPES } from './core/settings';
import { suggestZones } from './core/zones';
import { $, h, toast } from './dom';
import type { GeocodeResult } from './geocode';
import { geocode } from './geocode';
import { MapView } from './map';
import { renderDesignImage } from './designImage';
import { buildQuotePdf, quoteFileName, sharePdf } from './pdf';
import { requestPersistentStorage, store } from './store';
import { quotePage, quoteTab } from './views/quote';
import { defaultSettingsCopy, settingsPage } from './views/settings';

type Tab = 'summary' | 'areas' | 'pins' | 'quote' | 'details';
type Mode = { kind: 'idle' } | { kind: 'pickPin' } | { kind: 'placePin'; pinKind: PinKind } | { kind: 'trace' };

const state = {
  settings: undefined as unknown as Settings,
  property: null as Property | null,
  tab: 'summary' as Tab,
  selectedId: undefined as string | undefined,
  mode: { kind: 'idle' } as Mode,
  searchResults: [] as GeocodeResult[],
  sheetCollapsed: false,
};

const mapView = new MapView($('map'));

// ---------- helpers ----------

const fmtSqft = (n: number) => `${Math.round(n).toLocaleString('en-US')} ft²`;
const HEAD_LABEL = HEAD_LABELS;

function zoningFor(p: Property) {
  return suggestZones(
    p.areas.map((a) => ({ headType: a.headType, sqft: polygonAreaSqft(a.ring) })),
    state.settings.zoneRules,
    p.availableGpm,
  );
}

let saveTimer: number | undefined;
function saveSoon(): void {
  clearTimeout(saveTimer);
  saveTimer = window.setTimeout(saveNow, 400);
}
function saveNow(): void {
  clearTimeout(saveTimer);
  if (state.property) void store.saveProperty(state.property);
}
window.addEventListener('pagehide', saveNow);
document.addEventListener('visibilitychange', () => document.visibilityState === 'hidden' && saveNow());

let autoCollapsed = false;
function setMode(mode: Mode): void {
  mapView.stopMode();
  state.mode = mode;
  if (mode.kind === 'placePin') {
    mapView.placePin((pos) => addPin(mode.pinKind, pos));
  } else if (mode.kind === 'trace') {
    mapView.startTrace(addArea);
  }
  // Give the map the whole screen while he's tapping on it, and reopen the
  // panel afterwards if we were the ones who closed it.
  const tapping = mode.kind === 'placePin' || mode.kind === 'trace';
  if (tapping && !state.sheetCollapsed && state.property) {
    state.sheetCollapsed = autoCollapsed = true;
    renderSheet();
  } else if (mode.kind === 'idle' && autoCollapsed) {
    autoCollapsed = false;
    if (state.sheetCollapsed && state.property) {
      state.sheetCollapsed = false;
      renderSheet();
    }
  }
  renderTools();
}

function select(id: string | undefined, tab?: Tab): void {
  state.selectedId = id;
  if (tab) state.tab = tab;
  state.sheetCollapsed = false;
  autoCollapsed = false;
  redrawMap();
  renderSheet();
  if (id) {
    if (state.property?.areas.some((a) => a.id === id)) mapView.editArea(id);
    document.getElementById(`card-${id}`)?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  }
}

// ---------- mutations ----------

function addPin(kind: PinKind, position: LatLng): void {
  const p = state.property;
  if (!p) return;
  const pin: Pin = { id: newId(), kind, position, note: '' };
  p.pins.push(pin);
  saveNow();
  state.mode = { kind: 'idle' };
  renderTools();
  select(pin.id, 'pins');
}

function addArea(ring: LatLng[]): void {
  const p = state.property;
  if (!p) return;
  const area: Area = { id: newId(), ring, surface: 'turf', headType: 'spray', note: '' };
  p.areas.push(area);
  saveNow();
  state.mode = { kind: 'idle' };
  renderTools();
  select(area.id, 'areas');
}

const mapHandlers = {
  onAreaTap: (id: string) => state.mode.kind === 'idle' && select(id, 'areas'),
  onPinTap: (id: string) => state.mode.kind === 'idle' && select(id, 'pins'),
  onPinMoved(id: string, pos: LatLng) {
    const pin = state.property?.pins.find((x) => x.id === id);
    if (pin) {
      pin.position = pos;
      saveNow();
    }
  },
  onAreaEdited(id: string, ring: LatLng[]) {
    const area = state.property?.areas.find((x) => x.id === id);
    if (area) {
      area.ring = ring;
      saveNow();
      renderSheet();
    }
  },
};

function redrawMap(): void {
  mapView.renderProperty(state.property, mapHandlers, state.selectedId);
}

// Tapping empty map clears the selection.
mapView.map.on('click', () => {
  if (state.mode.kind === 'idle' && state.selectedId) select(undefined);
});
// Remember where he left the map for each property.
mapView.map.on('moveend', () => {
  if (!state.property) return;
  state.property.center = mapView.center();
  state.property.zoom = mapView.zoom();
  saveSoon();
});

// ---------- top bar ----------

function renderTopbar(): void {
  const bar = $('topbar');
  if (!state.property) {
    const input = h('input', { type: 'search', placeholder: 'Search address…', enterkeyhint: 'search', autocomplete: 'street-address' });
    const form = h(
      'form',
      {
        class: 'search',
        onsubmit: async (e: Event) => {
          e.preventDefault();
          const q = input.value.trim();
          if (!q) return;
          input.blur();
          try {
            state.searchResults = await geocode(q);
            if (state.searchResults.length === 0) toast('No matches. Try adding the city.');
            else mapView.goTo(state.searchResults[0].position, 19);
          } catch (err) {
            toast((err as Error).message);
          }
          renderSheet();
        },
      },
      input,
      h('button', { type: 'submit', class: 'btn primary' }, 'Search'),
      h('button', { type: 'button', class: 'btn', title: 'My location', onclick: locateMe }, '◎'),
      h('a', { class: 'btn', title: 'Settings', href: '#/settings' }, '⚙'),
    );
    bar.replaceChildren(form);
  } else {
    bar.replaceChildren(
      h('div', { class: 'titlebar' },
        h('button', { class: 'btn', onclick: () => (location.hash = '#/') }, '‹ Properties'),
        h('div', { class: 'title' }, propertyTitle(state.property)),
        h('button', { class: 'btn', title: 'My location', onclick: locateMe }, '◎'),
      ),
    );
  }
}

function locateMe(): void {
  mapView.locate(
    (pos) => mapView.goTo(pos, 20),
    (msg) => toast(msg),
  );
}

// ---------- floating tools ----------

function renderTools(): void {
  const el = $('tools');
  const m = state.mode;
  if (!state.property) return el.replaceChildren();

  if (m.kind === 'idle') {
    el.replaceChildren(
      h('button', { class: 'btn tool', onclick: () => setMode({ kind: 'pickPin' }) }, '+ Pin'),
      h('button', { class: 'btn tool', onclick: () => setMode({ kind: 'trace' }) }, '✎ Trace area'),
    );
  } else if (m.kind === 'pickPin') {
    el.replaceChildren(
      h('div', { class: 'banner' }, 'What are you marking?'),
      h('div', { class: 'pin-grid' },
        PIN_KINDS.map((k) =>
          h('button', { class: 'btn', onclick: () => setMode({ kind: 'placePin', pinKind: k.kind }) },
            h('span', { class: 'pin small', style: `background:${k.color}` }, k.letter), ' ', k.label),
        ),
      ),
      h('button', { class: 'btn', onclick: () => setMode({ kind: 'idle' }) }, 'Cancel'),
    );
  } else if (m.kind === 'placePin') {
    el.replaceChildren(
      h('div', { class: 'banner' }, `Tap the map to place: ${pinKindInfo(m.pinKind).label}`),
      h('button', { class: 'btn', onclick: () => setMode({ kind: 'idle' }) }, 'Cancel'),
    );
  } else if (m.kind === 'trace') {
    el.replaceChildren(
      h('div', { class: 'banner' }, 'Tap each corner. Tap the first point or Finish to close.'),
      h('div', { class: 'row' },
        h('button', { class: 'btn', onclick: () => mapView.undoTracePoint() }, 'Undo point'),
        h('button', { class: 'btn primary', onclick: () => mapView.finishTrace() }, 'Finish'),
        h('button', { class: 'btn', onclick: () => setMode({ kind: 'idle' }) }, 'Cancel'),
      ),
    );
  }
}

// ---------- bottom sheet ----------

function renderSheet(): void {
  const sheet = $('sheet');
  sheet.classList.toggle('collapsed', state.sheetCollapsed);
  const handle = h('button', {
    class: 'handle',
    'aria-label': state.sheetCollapsed ? 'Expand panel' : 'Collapse panel',
    onclick: () => {
      state.sheetCollapsed = !state.sheetCollapsed;
      renderSheet();
    },
  });
  sheet.replaceChildren(handle, state.property ? propertySheet(state.property) : homeSheet());
}

function homeSheet(): HTMLElement {
  const body = h('div', { class: 'sheet-body' });

  if (state.searchResults.length) {
    body.append(
      h('h3', {}, 'Search results'),
      ...state.searchResults.map((r) =>
        h('div', { class: 'card' },
          h('div', { class: 'card-title', onclick: () => mapView.goTo(r.position, 19) }, r.label),
          h('button', { class: 'btn primary', onclick: () => createProperty(r.position, r.label) }, 'Start property here'),
        ),
      ),
    );
  }

  body.append(
    h('div', { class: 'row space' },
      h('h3', {}, 'Properties'),
      h('button', { class: 'btn', onclick: () => createProperty(mapView.center(), '') }, '+ New at map center'),
    ),
  );
  const list = h('div', {}, h('p', { class: 'muted' }, 'Loading…'));
  body.append(list);
  void store.listProperties().then((props) => {
    list.replaceChildren(
      ...(props.length
        ? props.map((p) =>
            h('a', { class: 'card link', href: `#/p/${p.id}` },
              h('div', { class: 'card-title' }, propertyTitle(p)),
              h('div', { class: 'muted' },
                [p.customerName ? p.address : '', `${p.areas.length} areas · ${p.pins.length} pins`].filter(Boolean).join(' · ')),
            ),
          )
        : [h('p', { class: 'muted' }, 'No properties yet. Search an address above, then tap “Start property here”.')]),
    );
  });
  return body;
}

async function createProperty(center: LatLng, address: string): Promise<void> {
  const p = newProperty(center, address);
  await store.saveProperty(p);
  state.searchResults = [];
  location.hash = `#/p/${p.id}`;
}

function propertySheet(p: Property): HTMLElement {
  const tabs: [Tab, string][] = [
    ['summary', 'Summary'],
    ['areas', `Areas (${p.areas.length})`],
    ['pins', `Pins (${p.pins.length})`],
    ['quote', 'Quote'],
    ['details', 'Details'],
  ];
  const tabBar = h('nav', { class: 'tabs' },
    tabs.map(([t, label]) =>
      h('button', {
        class: `tab${state.tab === t ? ' active' : ''}`,
        onclick: () => {
          state.tab = t;
          state.sheetCollapsed = false;
          renderSheet();
        },
      }, label),
    ),
  );
  const body = h('div', { class: 'sheet-body' });
  if (state.tab === 'summary') body.append(summaryTab(p));
  if (state.tab === 'areas') body.append(areasTab(p));
  if (state.tab === 'pins') body.append(pinsTab(p));
  if (state.tab === 'quote') {
    body.append(quoteTab(p, state.settings, zoningFor(p).totalZones, {
      onDraftChange() {
        saveNow();
        renderSheet();
      },
      onCreate: (note) => createQuote(p, note),
      onOpen: (q) => (location.hash = `#/p/${p.id}/q/${q.id}`),
      onDelete(q) {
        p.quotes = p.quotes.filter((x) => x.id !== q.id);
        saveNow();
        renderSheet();
      },
    }));
  }
  if (state.tab === 'details') body.append(detailsTab(p));
  return h('div', { class: 'sheet-inner' }, tabBar, body);
}

function summaryTab(p: Property): HTMLElement {
  const zoning = zoningFor(p);
  if (p.areas.length === 0) {
    return h('p', { class: 'muted' }, 'Trace the lawn and bed areas to get square footage and a suggested zone count.');
  }
  const numbered = new Set(p.areas.map((a) => a.zone).filter((z) => z !== undefined)).size;
  const anyFlowLimited = HEAD_TYPES.some((t) => zoning.byHeadType[t].flowLimited);
  return h('div', {},
    h('table', { class: 'summary' },
      h('thead', {}, h('tr', {}, h('th', {}, 'Type'), h('th', {}, 'Area'), h('th', {}, 'Zones'))),
      h('tbody', {},
        HEAD_TYPES.filter((t) => zoning.byHeadType[t].sqft > 0).map((t) =>
          h('tr', {},
            h('td', {}, h('span', { class: 'swatch', style: `background:${HEAD_COLORS[t]}` }), HEAD_LABEL[t]),
            h('td', {}, fmtSqft(zoning.byHeadType[t].sqft)),
            h('td', {}, String(zoning.byHeadType[t].zones), zoning.byHeadType[t].flowLimited ? ' *' : ''),
          ),
        ),
        h('tr', { class: 'total' }, h('td', {}, 'Suggested total'), h('td', {}), h('td', {}, String(zoning.totalZones))),
      ),
    ),
    anyFlowLimited && h('p', { class: 'muted' }, `* More zones because the water source supplies only ${p.availableGpm} GPM.`),
    p.availableGpm === undefined && h('p', { class: 'muted' }, 'Tip: add the available GPM under Details to account for water supply.'),
    numbered > 0 && h('p', {}, `You've numbered ${numbered} zone${numbered === 1 ? '' : 's'} on the map.`),
  );
}

function areasTab(p: Property): HTMLElement {
  if (p.areas.length === 0) return h('p', { class: 'muted' }, 'No areas yet. Tap “✎ Trace area” to outline a lawn or bed.');
  return h('div', {},
    p.areas.map((a, i) => {
      const card = h('div', { class: `card${a.id === state.selectedId ? ' selected' : ''}`, id: `card-${a.id}` },
        h('div', { class: 'row space' },
          h('div', { class: 'card-title', onclick: () => select(a.id) },
            h('span', { class: 'swatch', style: `background:${HEAD_COLORS[a.headType]}` }),
            `Area ${i + 1} · ${fmtSqft(polygonAreaSqft(a.ring))}`),
          h('button', {
            class: 'btn danger small',
            onclick: () => {
              if (!confirm('Delete this area?')) return;
              p.areas = p.areas.filter((x) => x.id !== a.id);
              saveNow();
              select(undefined);
            },
          }, 'Delete'),
        ),
        h('div', { class: 'fields' },
          field('Surface', h('select', {
            value: a.surface,
            onchange: (e: Event) => {
              a.surface = (e.target as HTMLSelectElement).value as Surface;
              saveNow();
              redrawMap();
            },
          }, h('option', { value: 'turf' }, 'Turf'), h('option', { value: 'bed' }, 'Bed'))),
          field('Heads', h('select', {
            value: a.headType,
            onchange: (e: Event) => {
              a.headType = (e.target as HTMLSelectElement).value as HeadType;
              saveNow();
              redrawMap();
              renderSheet();
            },
          }, HEAD_TYPES.map((t) => h('option', { value: t }, HEAD_LABEL[t])))),
          field('Zone #', h('input', {
            type: 'number', inputmode: 'numeric', min: 1, value: a.zone ?? '',
            onchange: (e: Event) => {
              const v = parseInt((e.target as HTMLInputElement).value, 10);
              a.zone = Number.isFinite(v) && v > 0 ? v : undefined;
              saveNow();
              redrawMap();
            },
          })),
        ),
        field('Note', h('input', {
          type: 'text', value: a.note, placeholder: 'e.g. shady, slopes toward street',
          oninput: (e: Event) => { a.note = (e.target as HTMLInputElement).value; saveSoon(); },
        })),
        a.id === state.selectedId && h('p', { class: 'muted' }, 'Drag the white corner points on the map to adjust the shape.'),
      );
      return card;
    }),
  );
}

function pinsTab(p: Property): HTMLElement {
  if (p.pins.length === 0) return h('p', { class: 'muted' }, 'No pins yet. Tap “+ Pin” to mark the controller, valves, backflow and so on.');
  return h('div', {},
    p.pins.map((pin) => {
      const info = pinKindInfo(pin.kind);
      return h('div', { class: `card${pin.id === state.selectedId ? ' selected' : ''}`, id: `card-${pin.id}` },
        h('div', { class: 'row space' },
          h('div', { class: 'card-title', onclick: () => { mapView.goTo(pin.position, Math.max(mapView.zoom(), 19)); select(pin.id); } },
            h('span', { class: 'pin small', style: `background:${info.color}` }, info.letter), ' ', info.label),
          h('button', {
            class: 'btn danger small',
            onclick: () => {
              if (!confirm(`Delete this ${info.label.toLowerCase()} pin?`)) return;
              p.pins = p.pins.filter((x) => x.id !== pin.id);
              saveNow();
              select(undefined);
            },
          }, 'Delete'),
        ),
        field('Type', h('select', {
          value: pin.kind,
          onchange: (e: Event) => {
            pin.kind = (e.target as HTMLSelectElement).value as PinKind;
            saveNow();
            redrawMap();
            renderSheet();
          },
        }, PIN_KINDS.map((k) => h('option', { value: k.kind }, k.label)))),
        field('Note', h('textarea', {
          rows: 2, placeholder: 'e.g. valves 1–3, lid under mulch by AC unit',
          oninput: (e: Event) => { pin.note = (e.target as HTMLTextAreaElement).value; saveSoon(); },
        }, pin.note)),
        h('p', { class: 'muted' }, 'Drag the pin on the map to move it.'),
      );
    }),
  );
}

function detailsTab(p: Property): HTMLElement {
  const text = (label: string, key: 'customerName' | 'phone' | 'address', type = 'text') =>
    field(label, h('input', {
      type, value: p[key],
      autocomplete: key === 'phone' ? 'tel' : 'off',
      oninput: (e: Event) => {
        p[key] = (e.target as HTMLInputElement).value;
        saveSoon();
        if (key !== 'phone') renderTopbar();
      },
    }));
  return h('div', {},
    text('Customer name', 'customerName'),
    text('Phone', 'phone', 'tel'),
    p.phone && h('p', {}, h('a', { href: `tel:${p.phone.replace(/[^\d+]/g, '')}` }, `Call ${p.phone}`)),
    text('Address', 'address'),
    field('Available water (GPM)', h('input', {
      type: 'number', inputmode: 'decimal', min: 0, step: 0.5, value: p.availableGpm ?? '', placeholder: 'unknown',
      onchange: (e: Event) => {
        const v = parseFloat((e.target as HTMLInputElement).value);
        p.availableGpm = Number.isFinite(v) && v > 0 ? v : undefined;
        saveNow();
      },
    })),
    field('Notes', h('textarea', {
      rows: 4, placeholder: 'Gate code, dog, controller brand, anything',
      oninput: (e: Event) => { p.notes = (e.target as HTMLTextAreaElement).value; saveSoon(); },
    }, p.notes)),
    h('button', {
      class: 'btn danger',
      onclick: async () => {
        if (!confirm(`Delete “${propertyTitle(p)}” and everything on it? This cannot be undone.`)) return;
        await store.deleteProperty(p.id);
        state.property = null;
        location.hash = '#/';
      },
    }, 'Delete property'),
  );
}

function field(label: string, input: HTMLElement): HTMLElement {
  return h('label', { class: 'field' }, h('span', {}, label), input);
}

// ---------- quotes ----------

function createQuote(p: Property, note: string): void {
  const choices = { ...p.quoteDraft! };
  const calc = installQuote(choices, state.settings);
  const q: SavedQuote = {
    id: newId(),
    number: quoteNumber(p),
    createdAt: new Date().toISOString(),
    choices,
    ...calc,
    detail: 'zones',
    note,
    design: structuredClone({ areas: p.areas, pins: p.pins }),
  };
  p.quotes.push(q);
  saveNow();
  location.hash = `#/p/${p.id}/q/${q.id}`;
}

// ---------- full-screen pages (settings, quote) ----------

function showPage(title: string, backHash: string, body: HTMLElement): void {
  const page = $('page');
  page.replaceChildren(
    h('div', { class: 'page-head' },
      h('a', { class: 'btn', href: backHash }, '‹ Back'),
      h('div', { class: 'title' }, title),
    ),
    body,
  );
  page.hidden = false;
}

function hidePage(): void {
  $('page').hidden = true;
  $('page').replaceChildren();
}

function showSettings(): void {
  showPage('Settings', '#/', settingsPage(
    state.settings,
    () => void store.saveSettings(state.settings),
    () => {
      state.settings = defaultSettingsCopy();
      void store.saveSettings(state.settings);
      showSettings();
      toast('Settings reset to defaults');
    },
  ));
}

let quoteRenderToken = 0;
function showQuote(p: Property, q: SavedQuote): void {
  const token = ++quoteRenderToken;
  const imageBox = h('div', { class: 'design-img' }, h('p', { class: 'muted' }, 'Drawing the design…'));
  let pdf: Promise<Blob> | null = null;

  showPage(`Quote #${q.number}`, `#/p/${p.id}`, quotePage(p, q, state.settings, imageBox, {
    onDetailChange(detail) {
      q.detail = detail;
      saveNow();
      showQuote(p, q);
    },
    async onShare() {
      if (!pdf) return toast('Still preparing the PDF…');
      try {
        const result = await sharePdf(await pdf, quoteFileName(p, q));
        if (result === 'downloaded') toast('PDF downloaded');
      } catch (err) {
        toast(`Could not share: ${(err as Error).message}`);
      }
    },
  }));

  // Render the image, then build the PDF right away so tapping Share can open
  // the share sheet immediately (iOS rejects share() if the tap was too long ago).
  renderDesignImage({ ...q.design, center: p.center }, q.detail)
    .then((canvas) => {
      if (token !== quoteRenderToken) return;
      const img = new Image();
      img.alt = 'Irrigation design';
      img.src = canvas.toDataURL('image/jpeg', 0.9);
      imageBox.replaceChildren(img);
      pdf = buildQuotePdf(p, q, state.settings, canvas);
    })
    .catch((err) => {
      if (token !== quoteRenderToken) return;
      imageBox.replaceChildren(h('p', { class: 'muted' }, `Could not draw the design image: ${(err as Error).message}`));
    });
}

// ---------- routing ----------

async function route(): Promise<void> {
  saveNow();
  setMode({ kind: 'idle' });
  state.selectedId = undefined;
  hidePage();

  if (location.hash === '#/settings') {
    showSettings();
    return;
  }

  const match = location.hash.match(/^#\/p\/([^/]+)(?:\/q\/([^/]+))?$/);
  if (match) {
    const [, id, quoteId] = match;
    const entering = state.property?.id !== id;
    const p = entering ? await store.getProperty(id) : state.property;
    if (!p) {
      toast('Property not found');
      location.hash = '#/';
      return;
    }
    state.property = p;
    if (entering) {
      state.tab = 'summary';
      mapView.goTo(p.center, p.zoom);
    }
    if (quoteId) {
      const q = p.quotes.find((x) => x.id === quoteId);
      if (!q) {
        location.hash = `#/p/${id}`;
        return;
      }
      showQuote(p, q);
    }
  } else {
    const wasInProperty = !!state.property;
    state.property = null; // clear first, so the zoom-out isn't saved as the property's view
    if (wasInProperty) mapView.showOverview();
  }
  renderTopbar();
  renderTools();
  renderSheet();
  redrawMap();
}

async function start(): Promise<void> {
  state.settings = await store.getSettings();
  void requestPersistentStorage();
  window.addEventListener('hashchange', () => void route());
  await route();
}

void start();
