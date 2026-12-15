// Private badges: small milestones an employee sees only in their own My progress. No leaderboard, no sharing.
// Each badge is worked out from the employee's own records, ratings, goal and the learning paths, with the day
// it was earned, so the same history always gives the same badges.
import { STREAK_SECONDS, addDays } from './reading-activity.mjs';
import { finishedDay } from './reading-stats.mjs';
import { msg } from './i18n.mjs';

export const BADGES = [
  { id: 'first-book', name: msg('First book'), description: msg('Finished your first book.'), icon: 'book' },
  { id: 'books-5', name: msg('Five books'), description: msg('Finished 5 books.'), icon: 'books' },
  { id: 'books-10', name: msg('Ten books'), description: msg('Finished 10 books.'), icon: 'books' },
  { id: 'books-25', name: msg('Twenty-five books'), description: msg('Finished 25 books.'), icon: 'library' },
  { id: 'books-50', name: msg('Fifty books'), description: msg('Finished 50 books.'), icon: 'library' },
  { id: 'streak-3', name: msg('On a roll'), description: msg('Read on 3 days in a row.'), icon: 'flame' },
  { id: 'streak-7', name: msg('A week of reading'), description: msg('Read on 7 days in a row.'), icon: 'flame' },
  { id: 'streak-30', name: msg('A month of reading'), description: msg('Read on 30 days in a row.'), icon: 'flame' },
  { id: 'explorer', name: msg('Explorer'), description: msg('Finished books from 5 collections.'), icon: 'compass' },
  { id: 'first-review', name: msg('First rating'), description: msg('Rated a book.'), icon: 'star' },
  { id: 'helpful', name: msg('Helpful reader'), description: msg('Rated 5 books.'), icon: 'star' },
  { id: 'goal', name: msg('Goal reached'), description: msg('Reached your reading goal for the year.'), icon: 'target' },
  { id: 'path', name: msg('Path finished'), description: msg('Finished every book in a learning path.'), icon: 'route' },
  { id: 'night-owl', name: msg('Night owl'), description: msg('Finished a book after 10 pm.'), icon: 'moon' },
  { id: 'early-bird', name: msg('Early bird'), description: msg('Finished a book before 8 am.'), icon: 'sun' },
];

const localHour = iso => new Date(iso).getHours();

/** The day each run of reading days first reached the given lengths. */
function streakDays(records, lengths) {
  const byDay = new Map();
  for (const record of Object.values(records)) for (const [day, seconds] of Object.entries(record?.activity || {})) byDay.set(day, (byDay.get(day) || 0) + seconds);
  const reached = {};
  let run = 0, previous = '';
  for (const day of [...byDay].filter(([, seconds]) => seconds >= STREAK_SECONDS).map(([day]) => day).sort()) {
    run = previous && addDays(previous, 1) === day ? run + 1 : 1; previous = day;
    for (const length of lengths) if (run >= length && !reached[length]) reached[length] = day;
  }
  return reached;
}

/**
 * The badges an employee has earned, oldest first: [{id, earnedAt}] where earnedAt is a local day (YYYY-MM-DD).
 * goal is this year's goal ({year, books}) if one is set; paths are the published learning paths.
 */
export function earnedBadges({ records = {}, bookOf = () => undefined, reviews = [], goal = null, paths = [], hour = localHour }) {
  const earned = [], add = (id, day) => { if (day) earned.push({ id, earnedAt: day }); };
  const finished = Object.entries(records).map(([id, record]) => ({ id, record, day: finishedDay(record) })).filter(item => item.day).sort((a, b) => a.day.localeCompare(b.day));
  add('first-book', finished[0]?.day);
  for (const count of [5, 10, 25, 50]) add('books-' + count, finished[count - 1]?.day);
  const streaks = streakDays(records, [3, 7, 30]);
  for (const length of [3, 7, 30]) add('streak-' + length, streaks[length]);
  const collections = new Set();
  for (const item of finished) {
    const name = bookOf(item.id)?.category;
    if (name && !collections.has(name)) { collections.add(name); if (collections.size === 5) { add('explorer', item.day); break; } }
  }
  const rated = [...reviews].filter(review => review.createdAt).sort((a, b) => String(a.createdAt).localeCompare(String(b.createdAt)));
  add('first-review', rated[0]?.createdAt.slice(0, 10));
  add('helpful', rated[4]?.createdAt.slice(0, 10));
  if (goal?.books) add('goal', finished.filter(item => item.day.startsWith(String(goal.year)))[goal.books - 1]?.day);
  const done = new Map(finished.map(item => [item.id, item.day]));
  const pathDays = paths.filter(path => path.bookIds?.length && path.bookIds.every(id => done.has(id))).map(path => path.bookIds.map(id => done.get(id)).sort().at(-1)).sort();
  add('path', pathDays[0]);
  const at = item => item.record.completedAt && Number.isFinite(Date.parse(item.record.completedAt)) ? hour(item.record.completedAt) : null;
  add('night-owl', finished.find(item => { const value = at(item); return value !== null && (value >= 22 || value < 4); })?.day);
  add('early-bird', finished.find(item => { const value = at(item); return value !== null && value >= 5 && value < 8; })?.day);
  const order = new Map(BADGES.map((badge, index) => [badge.id, index]));
  return earned.sort((a, b) => a.earnedAt.localeCompare(b.earnedAt) || order.get(a.id) - order.get(b.id));
}
