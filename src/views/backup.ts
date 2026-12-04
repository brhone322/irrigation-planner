// Settings → Backup section: last backup date, export, import.

import { needsBackupNudge } from '../core/backup';
import { h } from '../dom';
import { fmtDate } from './quote';

export function backupSection(opts: {
  lastBackupAt: string | undefined;
  propertyCount: number;
  onExport: () => void;
  onImport: (file: File) => void;
}): HTMLElement {
  const fileInput = h('input', {
    type: 'file',
    accept: 'application/json,.json',
    hidden: true,
    onchange: () => {
      const file = fileInput.files?.[0];
      fileInput.value = ''; // so picking the same file again still fires
      if (file) opts.onImport(file);
    },
  });

  return h('section', { class: 'settings-section' },
    h('h3', {}, 'Backup'),
    h('p', { class: 'muted' }, 'All data lives only on this device. Export a backup file and keep it somewhere safe (iCloud Drive, Google Drive, email).'),
    h('p', {}, `Last backup: ${opts.lastBackupAt ? fmtDate(opts.lastBackupAt) : 'never'}`),
    needsBackupNudge(opts.lastBackupAt, opts.propertyCount)
      && h('p', { class: 'warn' }, `It has been a while since your last backup. Export one now.`),
    h('div', { class: 'row' },
      h('button', { class: 'btn', onclick: opts.onExport }, 'Export backup'),
      h('button', { class: 'btn', onclick: () => fileInput.click() }, 'Import backup'),
      fileInput,
    ),
  );
}
