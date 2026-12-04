import { describe, expect, it } from 'vitest';
import { SCHEMA_VERSION, migrateProperty, newProperty } from './model';
import type { Property, Visit } from './model';
import { formatVisitDate, lastVisitDate, localDate, visitsNewestFirst } from './visits';

const visit = (id: string, date: string): Visit => ({ id, date, type: 'repair', notes: '' });

/** A stored record from before the visit log. */
function oldRecord(schemaVersion: number): Property {
  const { visits: _, ...rest } = newProperty({ lat: 28, lng: -81 });
  return { ...rest, schemaVersion } as Property;
}

describe('migrateProperty (visits)', () => {
  it('adds an empty visit list to older records', () => {
    for (const version of [1, 2]) {
      const p = migrateProperty(oldRecord(version));
      expect(p.visits).toEqual([]);
      expect(p.schemaVersion).toBe(SCHEMA_VERSION);
    }
  });

  it('keeps the visits of a current record', () => {
    const p = newProperty({ lat: 28, lng: -81 });
    p.visits.push(visit('a', '2027-03-03'));
    expect(migrateProperty(p).visits).toEqual([visit('a', '2027-03-03')]);
  });
});

describe('visitsNewestFirst', () => {
  it('orders by date, latest first, without changing the input', () => {
    const visits = [visit('mar', '2027-03-03'), visit('old', '2026-11-20'), visit('oct', '2027-10-01')];
    expect(visitsNewestFirst(visits).map((v) => v.id)).toEqual(['oct', 'mar', 'old']);
    expect(visits.map((v) => v.id)).toEqual(['mar', 'old', 'oct']);
  });

  it('puts the one logged last first when dates match', () => {
    const visits = [visit('first', '2027-03-03'), visit('second', '2027-03-03')];
    expect(visitsNewestFirst(visits).map((v) => v.id)).toEqual(['second', 'first']);
  });
});

describe('lastVisitDate', () => {
  it('is the latest date, or undefined with no visits', () => {
    expect(lastVisitDate([visit('a', '2027-03-03'), visit('b', '2027-01-09')])).toBe('2027-03-03');
    expect(lastVisitDate([])).toBeUndefined();
  });
});

describe('visit dates', () => {
  it('uses the local calendar date for today', () => {
    expect(localDate(new Date(2027, 2, 3, 23, 30))).toBe('2027-03-03');
  });

  it('formats without shifting the day', () => {
    expect(formatVisitDate('2027-03-03')).toBe('Mar 3, 2027');
    expect(formatVisitDate('2026-12-31')).toBe('Dec 31, 2026');
  });
});
