// Backup export and import: the storage and share steps around the pure
// format logic in core/backup.ts.

import { backupFileName, buildBackup, mergeProperties, parseBackup, settingsChanged } from './core/backup';
import { shareFile, type ShareResult } from './share';
import { store } from './store';

export async function exportBackup(): Promise<ShareResult> {
  const [properties, settings] = await Promise.all([store.listProperties(), store.getSettings()]);
  const now = new Date();
  const json = JSON.stringify(buildBackup(properties, settings, now), null, 2);
  const result = await shareFile(new Blob([json], { type: 'application/json' }), backupFileName(now), 'application/json');
  if (result !== 'cancelled') await store.setLastBackupAt(now.toISOString());
  return result;
}

export interface ImportSummary {
  /** Properties written (new plus updated). */
  imported: number;
  /** Of those, how many replaced an older copy on this device. */
  updated: number;
  settingsReplaced: boolean;
}

/**
 * Read a backup file and merge it in. Throws with a user-facing message if the
 * file is not a readable backup. `confirmSettings` is asked only when the
 * backup's settings differ from the current ones.
 */
export async function importBackup(file: File, confirmSettings: () => boolean): Promise<ImportSummary> {
  const backup = parseBackup(await file.text());
  const [local, current] = await Promise.all([store.listProperties(), store.getSettings()]);

  const replaceSettings = settingsChanged(current, backup.settings) && confirmSettings();
  const { write, added, updated } = mergeProperties(local, backup.properties);
  for (const p of write) await store.restoreProperty(p);
  if (replaceSettings) await store.saveSettings(backup.settings);

  return { imported: added + updated, updated, settingsReplaced: replaceSettings };
}
