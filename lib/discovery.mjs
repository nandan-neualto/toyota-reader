// Rows that help employees find their next book, as Libby and Goodreads have: new arrivals, what colleagues are reading,
// top rated, and "because you read". Shared figures are counts with minimum group sizes, so no row reveals what one
// person reads.
import { addDays } from './reading-activity.mjs';

export const NEW_ARRIVAL_DAYS = 60;
export const POPULAR_DAYS = 30;
export const POPULAR_MIN_READERS = 2;
export const CO_READERS_MIN = 3;
export const TOP_RATED_MIN = 3;
export const ROW_SIZE = 18;

const read = record => !!(record && (record.started || record.completed));
const lastTouched = record => String(record?.lastReadAt || record?.completedAt || record?.updatedAt || '');

/** Books added in the last 60 days, newest first. Built-in books carry old dates, so they only appear when truly new. */
export function newArrivals(books, today, { days = NEW_ARRIVAL_DAYS, limit = ROW_SIZE } = {}) {
  const since = addDays(today, -days);
  return books.filter(book => !book.personal && (book.addedAt || '').slice(0, 10) >= since)
    .sort((a, b) => (b.addedAt || '').localeCompare(a.addedAt || '') || a.title.localeCompare(b.title)).slice(0, limit);
}

/** Books with at least three ratings, best first. */
export function topRated(books, { minRatings = TOP_RATED_MIN, limit = ROW_SIZE } = {}) {
  return books.filter(book => (book.rating?.count ?? 0) >= minRatings)
    .sort((a, b) => b.rating.average - a.rating.average || b.rating.count - a.rating.count || a.title.localeCompare(b.title)).slice(0, limit);
}

/**
 * Books read most in the period, by number of readers. rows: [{userId, bookId, record}] with the parsed reading record.
 * Only books with at least two readers are listed.
 */
export function popularBooks(rows, today, { days = POPULAR_DAYS, minReaders = POPULAR_MIN_READERS, limit = ROW_SIZE } = {}) {
  const since = addDays(today, -days), readers = new Map();
  for (const { userId, bookId, record } of rows) {
    const recent = Object.entries(record?.activity ?? {}).some(([day, seconds]) => day >= since && Number(seconds) > 0);
    if (!recent) continue;
    if (!readers.has(bookId)) readers.set(bookId, new Set());
    readers.get(bookId).add(userId);
  }
  return [...readers].filter(([, people]) => people.size >= minReaders)
    .sort((a, b) => b[1].size - a[1].size || a[0].localeCompare(b[0])).slice(0, limit)
    .map(([id, people]) => ({ id, readers: people.size }));
}

/**
 * "Because you read X": other books read by people who also read the employee's most recent book. A book is suggested
 * only when at least three other people read both, and never when the employee has started it already.
 */
export function becauseYouRead(rows, userId, { minShared = CO_READERS_MIN, limit = ROW_SIZE } = {}) {
  const byUser = new Map(), own = [];
  for (const row of rows) {
    if (!read(row.record)) continue;
    if (!byUser.has(row.userId)) byUser.set(row.userId, new Set());
    byUser.get(row.userId).add(row.bookId);
    if (row.userId === userId) own.push(row);
  }
  const mine = byUser.get(userId) ?? new Set();
  own.sort((a, b) => lastTouched(b.record).localeCompare(lastTouched(a.record)));
  // Try the five most recent books until one has enough readers in common.
  for (const basis of own.slice(0, 5)) {
    const shared = new Map();
    for (const [person, books] of byUser) {
      if (person === userId || !books.has(basis.bookId)) continue;
      for (const id of books) if (id !== basis.bookId && !mine.has(id)) shared.set(id, (shared.get(id) ?? 0) + 1);
    }
    const ids = [...shared].filter(([, people]) => people >= minShared)
      .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).slice(0, limit).map(([id]) => id);
    if (ids.length) return { basis: basis.bookId, ids };
  }
  return null;
}

/** Normalises a search that found nothing: trimmed, lower case, single spaces; too short or too long is ignored. */
export function cleanSearchMiss(query) {
  const text = typeof query === 'string' ? query.trim().replace(/\s+/g, ' ').toLocaleLowerCase() : '';
  return text.length >= 2 && text.length <= 80 ? text : null;
}

/** A random book from the list, preferring ones the employee hasn't started. */
export function surprise(books, records = {}, random = Math.random) {
  const fresh = books.filter(book => !read(records[book.id]));
  const pool = fresh.length ? fresh : books;
  return pool.length ? pool[Math.floor(random() * pool.length)] : null;
}
