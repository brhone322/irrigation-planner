// Visit log ordering and dates. Dates are plain YYYY-MM-DD strings, never run
// through `new Date(string)`, which reads them as UTC and shows the day before.

import { newId, type SavedQuote, type Visit } from './model';

/** A new array, latest date first; on the same date, the one logged last comes first. */
export function visitsNewestFirst(visits: readonly Visit[]): Visit[] {
  return [...visits].reverse().sort((a, b) => b.date.localeCompare(a.date));
}

export function lastVisitDate(visits: readonly Visit[]): string | undefined {
  return visitsNewestFirst(visits)[0]?.date;
}

/** The local calendar date as YYYY-MM-DD. */
export function localDate(now = new Date()): string {
  const mm = String(now.getMonth() + 1).padStart(2, '0');
  const dd = String(now.getDate()).padStart(2, '0');
  return `${now.getFullYear()}-${mm}-${dd}`;
}

/** The visit that carried out a quote, dated today. */
export function visitFromQuote(q: Pick<SavedQuote, 'id' | 'number' | 'kind'>, now = new Date()): Visit {
  return { id: newId(), date: localDate(now), type: q.kind, notes: `Quote #${q.number}`, quoteId: q.id };
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/** "2027-03-03" -> "Mar 3, 2027" */
export function formatVisitDate(date: string): string {
  const [year, month, day] = date.split('-').map(Number);
  return `${MONTHS[month - 1]} ${day}, ${year}`;
}
