// An employee's own reading figures: time left in a book (as Kindle shows it), the Stats tab in My progress,
// and "Your year in books" (as Goodreads and StoryGraph show it). Everything here is computed in the browser
// from the employee's own records; none of it is shared.
import { STREAK_SECONDS, addDays, localDate, summarizeActivity } from './reading-activity.mjs';
import { finishedAt } from './feedback.mjs';
import { getReadingProgress } from './reading-progress.mjs';

/** Seconds read in one book, optionally only on days that start with a prefix such as "2026". */
export const secondsRead = (record, prefix = '') => Object.entries(record?.activity || {}).reduce((total, [day, seconds]) => day.startsWith(prefix) ? total + seconds : total, 0);
/** The local day a book was finished, or "" if it isn't. */
export const finishedDay = record => { const at = finishedAt(record); return at && Number.isFinite(Date.parse(at)) ? localDate(new Date(at)) : ''; };

const OWN_PACE_SECONDS = 600, OWN_PACE_PERCENT = 5;

/**
 * Seconds of reading left in a book, or null when there isn't enough to go on.
 * Uses this book's own pace once the employee has read it for 10 minutes and 5%; for a PDF it can
 * otherwise use their pace in pages across other PDFs. E-books have no fixed pages, so they need their own pace.
 */
export function timeLeft(record, format, records = {}, fallbackTotal = 0) {
  if (!record || record.completed) return null;
  const progress = getReadingProgress(record, format, fallbackTotal);
  if (progress.percent >= 100) return null;
  const own = secondsRead(record);
  if (own >= OWN_PACE_SECONDS && progress.percent >= OWN_PACE_PERCENT) return Math.round(own / progress.percent * (100 - progress.percent));
  if (format !== 'pdf' || !progress.total) return null;
  let seconds = 0, pages = 0;
  for (const other of Object.values(records)) {
    if (!other || other === record || !Array.isArray(other.readRanges)) continue;
    const read = getReadingProgress(other, 'pdf').pagesRead || 0, spent = secondsRead(other);
    if (read >= 5 && spent >= OWN_PACE_SECONDS) { seconds += spent; pages += read; }
  }
  if (pages < 20) return null;
  return Math.round(seconds / pages * Math.max(0, progress.total - (progress.pagesRead || 0)));
}

/** Seconds per collection, largest first; the rest after five are grouped as "Other". */
function byCollection(entries, bookOf, prefix = '') {
  const totals = new Map();
  for (const [id, record] of entries) {
    const seconds = secondsRead(record, prefix);
    if (!seconds) continue;
    const name = bookOf(id)?.category || 'Other';
    totals.set(name, (totals.get(name) || 0) + seconds);
  }
  const sorted = [...totals].map(([name, seconds]) => ({ name, seconds })).sort((a, b) => b.seconds - a.seconds || a.name.localeCompare(b.name));
  if (sorted.length <= 6) return sorted;
  const rest = sorted.slice(5).reduce((total, item) => total + item.seconds, 0);
  return [...sorted.slice(0, 5), { name: 'Other', seconds: rest, other: true }];
}

/** The Stats tab: this year's finished books by month, the last 12 weeks, time by collection and totals. */
export function readingStats(records = {}, bookOf = () => undefined, today = localDate()) {
  const year = today.slice(0, 4), entries = Object.entries(records);
  const finishedByMonth = new Array(12).fill(0);
  for (const [, record] of entries) { const day = finishedDay(record); if (day.startsWith(year)) finishedByMonth[Number(day.slice(5, 7)) - 1]++; }
  const summary = summarizeActivity(entries.map(([, record]) => record), today, 12);
  return {
    year: Number(year),
    finishedByMonth,
    finishedThisYear: finishedByMonth.reduce((total, count) => total + count, 0),
    finishedAllTime: entries.filter(([, record]) => record?.completed).length,
    started: entries.filter(([, record]) => record?.started || record?.completed).length,
    weeks: summary.calendar.map(week => ({ start: week[0].day, seconds: week.reduce((total, cell) => total + cell.seconds, 0) })),
    collections: byCollection(entries, bookOf),
    totalSeconds: entries.reduce((total, [, record]) => total + secondsRead(record), 0),
    streak: summary.streak,
    longest: summary.longest,
  };
}

/** The longest run of reading days (a minute or more) among the given days. */
function longestRun(days) {
  let longest = 0, run = 0, previous = '';
  for (const day of [...days].sort()) { run = previous && addDays(previous, 1) === day ? run + 1 : 1; longest = Math.max(longest, run); previous = day; }
  return longest;
}

/** "Your year in books" is offered from 1 December to 31 January, for the year just ending or ended. */
export function reviewYear(today = localDate()) {
  const month = Number(today.slice(5, 7)), year = Number(today.slice(0, 4));
  return month === 12 ? year : month === 1 ? year - 1 : null;
}

/** "Your year in books": the employee's own year, for the summary cards. */
export function yearInReview({ records = {}, bookOf = () => undefined, reviews = [], badges = [], year }) {
  const prefix = String(year), entries = Object.entries(records);
  const finished = entries.filter(([, record]) => finishedDay(record).startsWith(prefix))
    .map(([id, record]) => ({ id, day: finishedDay(record), seconds: secondsRead(record, prefix) })).sort((a, b) => a.day.localeCompare(b.day));
  const months = new Array(12).fill(0), days = new Map();
  for (const [, record] of entries) for (const [day, seconds] of Object.entries(record?.activity || {})) {
    if (!day.startsWith(prefix)) continue;
    months[Number(day.slice(5, 7)) - 1] += seconds;
    days.set(day, (days.get(day) || 0) + seconds);
  }
  const totalSeconds = months.reduce((total, seconds) => total + seconds, 0);
  const busiest = totalSeconds ? months.indexOf(Math.max(...months)) : -1;
  const rated = reviews.filter(review => String(review.createdAt || '').startsWith(prefix));
  const favourite = [...rated].sort((a, b) => b.rating - a.rating || String(b.updatedAt).localeCompare(String(a.updatedAt)))[0] || null;
  const collections = byCollection(entries, bookOf, prefix);
  return {
    year: Number(year),
    finished: finished.map(item => item.id),
    totalSeconds,
    activeDays: [...days.values()].filter(seconds => seconds >= STREAK_SECONDS).length,
    busiestMonth: busiest,
    busiestSeconds: busiest >= 0 ? months[busiest] : 0,
    topCollection: collections.find(item => !item.other)?.name || null,
    longestStreak: longestRun([...days].filter(([, seconds]) => seconds >= STREAK_SECONDS).map(([day]) => day)),
    favourite: favourite ? { bookId: favourite.bookId, rating: favourite.rating } : null,
    ratings: rated.length,
    reviewsWritten: rated.filter(review => review.review).length,
    badges: badges.filter(badge => badge.earnedAt.startsWith(prefix)).map(badge => badge.id),
  };
}
