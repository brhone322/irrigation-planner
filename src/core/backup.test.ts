import { describe, expect, it } from 'vitest';
import { backupFileName, buildBackup, importMessage, mergeProperties, needsBackupNudge, parseBackup, settingsChanged } from './backup';
import { newProperty } from './model';
import type { Property } from './model';
import { newSavedQuote } from './savedQuote';
import { DEFAULT_SETTINGS } from './settings';

function prop(id: string, updatedAt: string, extra: Partial<Property> = {}): Property {
  return { ...newProperty({ lat: 28, lng: -81 }), id, updatedAt, ...extra };
}

describe('mergeProperties', () => {
  it('adds unknown properties and replaces only when the backup copy is newer', () => {
    const local = [
      prop('a', '2026-01-02T00:00:00.000Z', { customerName: 'local a' }),
      prop('b', '2026-01-05T00:00:00.000Z', { customerName: 'local b' }),
    ];
    const incoming = [
      prop('a', '2026-01-03T00:00:00.000Z', { customerName: 'backup a' }), // newer: replace
      prop('b', '2026-01-04T00:00:00.000Z', { customerName: 'backup b' }), // older: keep local
      prop('c', '2026-01-01T00:00:00.000Z', { customerName: 'backup c' }), // new: add
    ];
    const result = mergeProperties(local, incoming);

    expect(result.added).toBe(1);
    expect(result.updated).toBe(1);
    expect(result.write.map((p) => [p.id, p.customerName])).toEqual([
      ['a', 'backup a'],
      ['c', 'backup c'],
    ]);
  });

  it('keeps the local copy when timestamps are equal', () => {
    const t = '2026-01-02T00:00:00.000Z';
    const result = mergeProperties([prop('a', t)], [prop('a', t)]);
    expect(result).toEqual({ write: [], added: 0, updated: 0 });
  });
});

describe('parseBackup', () => {
  it('rejects text that is not JSON', () => {
    expect(() => parseBackup('{not json')).toThrow('not valid JSON');
  });

  it('rejects a JSON file that is not an Irrigation Planner backup', () => {
    expect(() => parseBackup(JSON.stringify({ hello: 1 }))).toThrow('not an Irrigation Planner backup');
    expect(() => parseBackup(JSON.stringify({ app: 'some-other-app', properties: [] }))).toThrow('not an Irrigation Planner backup');
    expect(() => parseBackup('[1,2,3]')).toThrow('not an Irrigation Planner backup');
  });

  it('rejects damaged property records', () => {
    const text = JSON.stringify({ app: 'irrigation-planner', schemaVersion: 2, settings: {}, properties: [{ id: 'x' }] });
    expect(() => parseBackup(text)).toThrow('damaged property records');
  });

  it('rejects a backup from a newer schema', () => {
    const text = JSON.stringify({ app: 'irrigation-planner', schemaVersion: 99, settings: {}, properties: [] });
    expect(() => parseBackup(text)).toThrow('newer version');
  });

  it('round-trips properties with saved quotes, visits and settings', () => {
    const p = prop('p1', '2026-02-01T00:00:00.000Z', { customerName: 'Pat' });
    p.quoteDraft = { zones: 3, controller: 'smart', backflow: true, rainSensor: false, permit: true };
    p.areas.push({ id: 'area', ring: [], surface: 'turf', headType: 'rotor', note: '' });
    p.quotes.push(newSavedQuote(p, structuredClone(DEFAULT_SETTINGS), 'thanks'));
    p.visits.push({ id: 'v1', date: '2026-01-15', type: 'repair', notes: 'replaced head' });
    const settings = { ...structuredClone(DEFAULT_SETTINGS), businessName: 'Sunny Sprinklers' };

    const text = JSON.stringify(buildBackup([p], settings, new Date('2026-02-02T12:00:00Z')));
    const parsed = parseBackup(text);

    expect(parsed.settings).toEqual(settings);
    expect(parsed.properties).toEqual([p]);
    expect(parsed.properties[0].quotes[0].note).toBe('thanks');
    expect(parsed.properties[0].visits).toEqual(p.visits);
  });

  it('migrates an older property record and fills in missing settings', () => {
    const old = { id: 'old', updatedAt: '2026-01-01T00:00:00.000Z', schemaVersion: 1, pins: [], areas: [] };
    const text = JSON.stringify({ app: 'irrigation-planner', schemaVersion: 1, settings: { businessName: 'Old Co' }, properties: [old] });
    const parsed = parseBackup(text);

    expect(parsed.properties[0]).toMatchObject({ id: 'old', schemaVersion: 3, quotes: [], visits: [] });
    expect(parsed.settings.businessName).toBe('Old Co');
    expect(parsed.settings.prices).toEqual(DEFAULT_SETTINGS.prices);
  });
});

describe('backupFileName', () => {
  it('uses the local date', () => {
    expect(backupFileName(new Date(2026, 11, 4, 9, 30))).toBe('irrigation-backup-2026-12-04.json');
  });
});

describe('settingsChanged', () => {
  it('is false for identical settings and true when a price differs', () => {
    const a = structuredClone(DEFAULT_SETTINGS);
    expect(settingsChanged(a, structuredClone(DEFAULT_SETTINGS))).toBe(false);
    const b = structuredClone(DEFAULT_SETTINGS);
    b.prices.perZone += 100;
    expect(settingsChanged(a, b)).toBe(true);
  });
});

describe('needsBackupNudge', () => {
  const now = new Date('2026-12-04T12:00:00Z');
  const daysAgo = (n: number) => new Date(now.getTime() - n * 864e5).toISOString();

  it('never nudges when there is no data', () => {
    expect(needsBackupNudge(undefined, 0, now)).toBe(false);
  });

  it('nudges when there is data and no backup yet', () => {
    expect(needsBackupNudge(undefined, 2, now)).toBe(true);
  });

  it('nudges only after 14 days', () => {
    expect(needsBackupNudge(daysAgo(13), 2, now)).toBe(false);
    expect(needsBackupNudge(daysAgo(15), 2, now)).toBe(true);
  });
});

describe('importMessage', () => {
  it('says nothing new when nothing was written and settings were kept', () => {
    expect(importMessage({ imported: 0, updated: 0, settingsReplaced: false })).toBe('Nothing new to import');
  });

  it('says settings were replaced when no property was new or newer', () => {
    expect(importMessage({ imported: 0, updated: 0, settingsReplaced: true }))
      .toBe('Settings replaced; no properties were new or newer');
  });

  it('reports properties imported and updated', () => {
    expect(importMessage({ imported: 1, updated: 0, settingsReplaced: false })).toBe('Imported 1 property (0 updated)');
    expect(importMessage({ imported: 3, updated: 2, settingsReplaced: false })).toBe('Imported 3 properties (2 updated)');
  });

  it('adds the settings note when properties and settings both changed', () => {
    expect(importMessage({ imported: 2, updated: 1, settingsReplaced: true }))
      .toBe('Imported 2 properties (1 updated); settings replaced');
  });
});
