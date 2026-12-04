// Storage boundary. Everything that saves or loads goes through `store`.
//
// Today: IndexedDB on the device (via idb-keyval).
// Later: a local-first wrapper that also syncs to a Google Drive folder.
// Keep the interface async and JSON-only so that swap stays a swap.

import { createStore, del, get, keys, set } from 'idb-keyval';
import type { Property } from './core/model';
import { migrateProperty } from './core/model';
import type { Settings } from './core/settings';
import { withDefaults } from './core/settings';

export interface Store {
  listProperties(): Promise<Property[]>;
  getProperty(id: string): Promise<Property | undefined>;
  saveProperty(p: Property): Promise<void>;
  /** Write a property exactly as given (keeps its updatedAt). For backup import only. */
  restoreProperty(p: Property): Promise<void>;
  deleteProperty(id: string): Promise<void>;
  getSettings(): Promise<Settings>;
  saveSettings(s: Settings): Promise<void>;
  getLastBackupAt(): Promise<string | undefined>;
  setLastBackupAt(iso: string): Promise<void>;
}

const db = createStore('irrigation-planner', 'kv');
const PROP_PREFIX = 'property:';

export const store: Store = {
  async listProperties() {
    const all = (await keys(db)).filter((k): k is string => typeof k === 'string' && k.startsWith(PROP_PREFIX));
    const props = await Promise.all(all.map((k) => get<Property>(k, db)));
    return props
      .filter((p): p is Property => !!p)
      .map(migrateProperty)
      .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  },
  async getProperty(id) {
    const p = await get<Property>(PROP_PREFIX + id, db);
    return p && migrateProperty(p);
  },
  async saveProperty(p) {
    p.updatedAt = new Date().toISOString();
    await set(PROP_PREFIX + p.id, p, db);
  },
  async restoreProperty(p) {
    await set(PROP_PREFIX + p.id, p, db);
  },
  deleteProperty: (id) => del(PROP_PREFIX + id, db),
  async getSettings() {
    return withDefaults(await get<Partial<Settings>>('settings', db));
  },
  saveSettings: (s) => set('settings', s, db),
  getLastBackupAt: () => get<string>('lastBackupAt', db),
  setLastBackupAt: (iso) => set('lastBackupAt', iso, db),
};

/**
 * Ask the browser not to evict our data. Matters most on iPhone, where
 * Safari can clear site data after ~7 days without a visit unless the app
 * was added to the home screen.
 */
export async function requestPersistentStorage(): Promise<boolean> {
  if (!navigator.storage?.persist) return false;
  if (await navigator.storage.persisted()) return true;
  return navigator.storage.persist();
}
