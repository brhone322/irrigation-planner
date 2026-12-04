// Backup file format: build, parse/validate, merge and staleness. Pure, no storage.
// The file is `{ app, exportedAt, schemaVersion, settings, properties }`.

import type { Property } from './model';
import { SCHEMA_VERSION, migrateProperty } from './model';
import type { Settings } from './settings';
import { withDefaults } from './settings';

export const BACKUP_APP = 'irrigation-planner';
/** Gentle reminder once the last backup is this old. */
export const BACKUP_NUDGE_DAYS = 14;

export interface Backup {
  app: typeof BACKUP_APP;
  exportedAt: string;
  schemaVersion: number;
  settings: Settings;
  properties: Property[];
}

export function buildBackup(properties: Property[], settings: Settings, now = new Date()): Backup {
  return {
    app: BACKUP_APP,
    exportedAt: now.toISOString(),
    schemaVersion: SCHEMA_VERSION,
    settings,
    properties,
  };
}

/** e.g. "irrigation-backup-2026-12-04.json" (local date). */
export function backupFileName(now = new Date()): string {
  const mm = String(now.getMonth() + 1).padStart(2, '0');
  const dd = String(now.getDate()).padStart(2, '0');
  return `irrigation-backup-${now.getFullYear()}-${mm}-${dd}.json`;
}

/**
 * Parse and validate backup text. Throws an Error with a message fit to show
 * the user when the file is not a backup this app can read.
 */
export function parseBackup(text: string): { settings: Settings; properties: Property[] } {
  let data: unknown;
  try {
    data = JSON.parse(text);
  } catch {
    throw new Error('That file is not valid JSON.');
  }
  if (!isObject(data) || data.app !== BACKUP_APP) {
    throw new Error('That is not an Irrigation Planner backup.');
  }
  if (typeof data.schemaVersion !== 'number' || data.schemaVersion > SCHEMA_VERSION) {
    throw new Error('This backup was made by a newer version of the app.');
  }
  if (!isObject(data.settings)) {
    throw new Error('The backup has no settings.');
  }
  if (!Array.isArray(data.properties) || !data.properties.every(isProperty)) {
    throw new Error('The backup has damaged property records.');
  }
  return {
    settings: withDefaults(data.settings as Partial<Settings>),
    properties: (data.properties as Property[]).map(migrateProperty),
  };
}

function isObject(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}

function isProperty(v: unknown): boolean {
  return isObject(v)
    && typeof v.id === 'string' && v.id !== ''
    && typeof v.updatedAt === 'string'
    && Array.isArray(v.pins)
    && Array.isArray(v.areas)
    && (v.quotes === undefined || Array.isArray(v.quotes))
    && (v.visits === undefined || Array.isArray(v.visits));
}

export interface MergeResult {
  /** Incoming properties that should be written over the local copies. */
  write: Property[];
  /** Properties not on this device yet. */
  added: number;
  /** Properties replaced because the backup copy is newer. */
  updated: number;
}

/** Merge by id: a property is taken only if it is new or its backup copy is newer. */
export function mergeProperties(local: Property[], incoming: Property[]): MergeResult {
  const byId = new Map(local.map((p) => [p.id, p]));
  const result: MergeResult = { write: [], added: 0, updated: 0 };
  for (const inc of incoming) {
    const cur = byId.get(inc.id);
    if (!cur) {
      result.added++;
      result.write.push(inc);
    } else if (Date.parse(inc.updatedAt) > Date.parse(cur.updatedAt)) {
      result.updated++;
      result.write.push(inc);
    }
  }
  return result;
}

/** True when the backup's settings would change what is on this device. */
export function settingsChanged(current: Settings, incoming: Settings): boolean {
  return JSON.stringify(withDefaults(current)) !== JSON.stringify(withDefaults(incoming));
}

/** Nudge when there is data and the last backup is missing or older than BACKUP_NUDGE_DAYS. */
export function needsBackupNudge(lastBackupAt: string | undefined, propertyCount: number, now = new Date()): boolean {
  if (propertyCount === 0) return false;
  if (!lastBackupAt) return true;
  return now.getTime() - Date.parse(lastBackupAt) > BACKUP_NUDGE_DAYS * 24 * 60 * 60 * 1000;
}

/** The toast after an import. Says what was written and whether settings were replaced. */
export function importMessage(s: { imported: number; updated: number; settingsReplaced: boolean }): string {
  const settings = s.settingsReplaced ? 'settings replaced' : '';
  if (s.imported === 0) {
    return s.settingsReplaced
      ? 'Settings replaced; no properties were new or newer'
      : 'Nothing new to import';
  }
  const n = `Imported ${s.imported} ${s.imported === 1 ? 'property' : 'properties'} (${s.updated} updated)`;
  return settings ? `${n}; ${settings}` : n;
}
