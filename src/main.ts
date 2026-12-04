// App controller: holds UI state, does routing and saving, wires map events to
// the data model, and hands data + callbacks to the views in ./views/.
//
// Routing is by URL hash so the phone's back gesture works:
//   #/                 property list + address search
//   #/settings         rates and business info
//   #/settings/catalog parts catalog
//   #/settings/repairs repair task templates
//   #/p/<id>           one property
//   #/p/<id>/q/<qid>   one saved quote (full-screen page)

import './style.css';
import type { LatLng } from './core/geo';
import type { Area, Pin, PinKind, Property, SavedQuote } from './core/model';
import { newId, newProperty } from './core/model';
import { newRepairQuote, newSavedQuote } from './core/savedQuote';
import type { Settings } from './core/settings';
import { visitFromQuote } from './core/visits';
import { $, toast } from './dom';
import type { GeocodeResult } from './geocode';
import { geocode } from './geocode';
import { MapView } from './map';
import { exportBackup, importBackup } from './backup';
import { shareText } from './share';
import { importMessage } from './core/backup';
import { requestPersistentStorage, store } from './store';
import { homeSheet } from './views/home';
import { hidePage, showPage } from './views/page';
import { propertySheet, type PropertySheetCallbacks, type Tab } from './views/propertySheet';
import { quoteScreen } from './views/quoteScreen';
import { catalogPage } from './views/catalog';
import { repairTasksPage } from './views/repairTasks';
import { backupSection } from './views/backup';
import { defaultSettingsCopy, settingsPage } from './views/settings';
import { sheetFrame } from './views/sheet';
import { mapTools, type Mode } from './views/tools';
import { topbar } from './views/topbar';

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

// ---------- saving ----------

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

// ---------- modes and selection ----------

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

// ---------- map wiring ----------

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

// ---------- top bar and floating tools ----------

async function search(query: string): Promise<void> {
  try {
    state.searchResults = await geocode(query);
    if (state.searchResults.length === 0) toast('No matches. Try adding the city.');
    else mapView.goTo(state.searchResults[0].position, 19);
  } catch (err) {
    toast((err as Error).message);
  }
  renderSheet();
}

function renderTopbar(): void {
  $('topbar').replaceChildren(topbar(state.property, {
    onSearch: (query) => void search(query),
    onLocate: () => mapView.locate((pos) => mapView.goTo(pos, 20), (msg) => toast(msg)),
    onBack: () => (location.hash = '#/'),
  }));
}

function renderTools(): void {
  if (!state.property) return $('tools').replaceChildren();
  $('tools').replaceChildren(...mapTools(state.mode, {
    onMode: setMode,
    onUndoPoint: () => mapView.undoTracePoint(),
    onFinishTrace: () => mapView.finishTrace(),
  }));
}

// ---------- bottom sheet ----------

let sheetShowing = '';
function renderSheet(): void {
  const sheet = $('sheet');
  // Redrawing the same tab keeps the scroll position, so editing a line far
  // down the estimate doesn't jump back to the top.
  const showing = `${state.property?.id}/${state.tab}`;
  const scrollTop = showing === sheetShowing ? sheet.querySelector('.sheet-body')?.scrollTop : undefined;
  sheetShowing = showing;
  sheet.classList.toggle('collapsed', state.sheetCollapsed);
  const p = state.property;
  const content = p
    ? propertySheet(p, state, propertyCallbacks(p))
    : homeSheet(state.searchResults, store.listProperties(), {
        onShowResult: (pos) => mapView.goTo(pos, 19),
        onStartProperty: (pos, address) => void createProperty(pos, address),
        onNewAtMapCenter: () => void createProperty(mapView.center(), ''),
      });
  sheet.replaceChildren(...sheetFrame(state.sheetCollapsed, content, () => {
    state.sheetCollapsed = !state.sheetCollapsed;
    renderSheet();
  }));
  const body = sheet.querySelector('.sheet-body');
  if (body && scrollTop) body.scrollTop = scrollTop;
}

async function createProperty(center: LatLng, address: string): Promise<void> {
  const p = newProperty(center, address);
  await store.saveProperty(p);
  state.searchResults = [];
  location.hash = `#/p/${p.id}`;
}

function propertyCallbacks(p: Property): PropertySheetCallbacks {
  return {
    save: saveNow,
    saveSoon,
    redrawMap,
    rerender: renderSheet,
    select,
    showPin(pin) {
      mapView.goTo(pin.position, Math.max(mapView.zoom(), 19));
      select(pin.id);
    },
    onTab(tab) {
      state.tab = tab;
      state.sheetCollapsed = false;
      renderSheet();
    },
    onCreateQuote(kind, note) {
      const create = kind === 'repair' ? newRepairQuote : newSavedQuote;
      const q = create(p, state.settings, note);
      p.quotes.push(q);
      saveNow();
      location.hash = `#/p/${p.id}/q/${q.id}`;
    },
    onOpenQuote: (q) => (location.hash = `#/p/${p.id}/q/${q.id}`),
    async onShareParts(text) {
      try {
        if ((await shareText(text)) === 'copied') toast('Parts list copied');
      } catch (err) {
        toast(`Could not share: ${(err as Error).message}`);
      }
    },
    onTitleChange: renderTopbar,
    async onDeleteProperty() {
      await store.deleteProperty(p.id);
      state.property = null;
      location.hash = '#/';
    },
  };
}

// ---------- full-screen pages (settings, quote) ----------

async function showSettings(): Promise<void> {
  const [lastBackupAt, properties] = await Promise.all([store.getLastBackupAt(), store.listProperties()]);
  showPage('Settings', '#/', settingsPage(
    state.settings,
    () => {
      void store.saveSettings(state.settings);
      applyImageryKey();
    },
    () => {
      state.settings = defaultSettingsCopy();
      void store.saveSettings(state.settings);
      applyImageryKey();
      void showSettings();
      toast('Settings reset to defaults');
    },
    backupSection({
      lastBackupAt,
      propertyCount: properties.length,
      onExport: async () => {
        try {
          const result = await exportBackup();
          if (result === 'downloaded') toast('Backup downloaded');
          if (result !== 'cancelled') void showSettings();
        } catch (err) {
          toast(`Backup failed: ${(err as Error).message}`);
        }
      },
      onImport: async (file) => {
        try {
          const s = await importBackup(file, () => confirm(
            'This backup has different business settings and prices. Replace yours with them? Quotes already sent keep their prices.',
          ));
          if (s.settingsReplaced) {
            state.settings = await store.getSettings();
            applyImageryKey();
          }
          toast(importMessage(s));
          void showSettings();
        } catch (err) {
          toast((err as Error).message);
        }
      },
    }),
  ));
}

function applyImageryKey(): void {
  mapView.setImageryKey(state.settings.imageryApiKey, () =>
    toast('Esri key was rejected, so the map is using keyless imagery. Check the key in Settings.'));
}

function showQuote(p: Property, q: SavedQuote): void {
  showPage(`Quote #${q.number}`, `#/p/${p.id}`, quoteScreen(p, q, state.settings,
    (detail) => {
      q.detail = detail;
      saveNow();
      showQuote(p, q);
    },
    () => {
      p.visits.push(visitFromQuote(q));
      saveNow();
      toast('Visit logged');
    },
  ));
}

// ---------- routing ----------

async function route(): Promise<void> {
  saveNow();
  setMode({ kind: 'idle' });
  state.selectedId = undefined;
  hidePage();

  if (location.hash === '#/settings') {
    await showSettings();
    return;
  }
  if (location.hash === '#/settings/catalog') {
    showPage('Parts catalog', '#/settings', catalogPage(state.settings.catalog, () => void store.saveSettings(state.settings)));
    return;
  }

  if (location.hash === '#/settings/repairs') {
    showPage('Repair tasks', '#/settings', repairTasksPage(state.settings, () => void store.saveSettings(state.settings)));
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
  applyImageryKey();
  void requestPersistentStorage();
  window.addEventListener('hashchange', () => void route());
  await route();
}

void start();
