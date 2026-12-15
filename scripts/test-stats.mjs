import test from 'node:test';
import assert from 'node:assert/strict';
import {readingStats, reviewYear, secondsRead, timeLeft, yearInReview} from '../lib/reading-stats.mjs';
import {BADGES, earnedBadges} from '../lib/badges.mjs';

const books = {a: {category: 'Business'}, b: {category: 'Science'}, c: {category: 'History'}, d: {category: 'Poetry'}, e: {category: 'Travel'}, f: {category: 'Business'}};
const bookOf = id => books[id];
const done = (day, extra = {}) => ({completed: true, started: true, completedAt: day + 'T12:00:00.000Z', ...extra});

test('time left uses the book’s own pace once there is enough of it', () => {
  // 20 minutes for a quarter of the book: an hour to go.
  assert.equal(timeLeft({percent: 25, furthestPercent: 25, activity: {'2026-12-01': 1200}}, 'epub'), 3600);
  assert.equal(timeLeft({percent: 3, furthestPercent: 3, activity: {'2026-12-01': 1200}}, 'epub'), null, 'under 5% read');
  assert.equal(timeLeft({percent: 50, furthestPercent: 50, activity: {'2026-12-01': 300}}, 'epub'), null, 'under 10 minutes read');
  assert.equal(timeLeft({percent: 50, completed: true, activity: {'2026-12-01': 3000}}, 'epub'), null, 'finished books have nothing left');
  assert.equal(timeLeft(undefined, 'pdf'), null);
});

test('a new PDF can borrow the employee’s pace in pages from other PDFs; an e-book cannot', () => {
  const other = {total: 100, readRanges: [[1, 40]], activity: {'2026-11-01': 2400}};
  const fresh = {total: 200, readRanges: [[1, 2]], percent: 1, activity: {'2026-12-01': 60}};
  assert.equal(timeLeft(fresh, 'pdf', {other, fresh}), 60 * 198);
  assert.equal(timeLeft({percent: 1, activity: {}}, 'epub', {other}), null);
  assert.equal(timeLeft(fresh, 'pdf', {fresh}), null, 'no other books to learn from');
});

test('stats count finished books by month, weekly minutes, collections and streaks', () => {
  const records = {
    a: done('2026-03-10', {activity: {'2026-12-08': 600, '2026-12-09': 1200}}),
    b: done('2026-03-20', {activity: {'2026-12-10': 300}}),
    c: done('2025-12-30'),
    d: {started: true, activity: {'2026-11-02': 900}},
  };
  const stats = readingStats(records, bookOf, '2026-12-10');
  assert.equal(stats.year, 2026);
  assert.equal(stats.finishedByMonth[2], 2);
  assert.equal(stats.finishedThisYear, 2);
  assert.equal(stats.finishedAllTime, 3);
  assert.equal(stats.started, 4);
  assert.equal(stats.weeks.length, 12);
  assert.equal(stats.weeks.at(-1).seconds, 2100);
  assert.equal(stats.totalSeconds, 3000);
  assert.equal(stats.streak, 3);
  assert.deepEqual(stats.collections.map(item => item.name), ['Business', 'Poetry', 'Science']);
});

test('collections beyond five are grouped as Other', () => {
  const records = Object.fromEntries(['a', 'b', 'c', 'd', 'e', 'g', 'h'].map((id, index) => [id, {activity: {'2026-12-01': 100 * (index + 1)}}]));
  const stats = readingStats(records, id => ({category: 'Collection ' + id}), '2026-12-10');
  assert.equal(stats.collections.length, 6);
  assert.deepEqual(stats.collections.at(-1), {name: 'Other', seconds: 300, other: true});
});

test('year in review is offered in December and January only, for the year ending or just ended', () => {
  assert.equal(reviewYear('2026-12-01'), 2026);
  assert.equal(reviewYear('2027-01-31'), 2026);
  assert.equal(reviewYear('2026-11-30'), null);
  assert.equal(reviewYear('2027-02-01'), null);
});

test('year in review sums only that year', () => {
  const records = {
    a: done('2026-02-01', {activity: {'2026-01-30': 600, '2026-01-31': 600, '2026-02-01': 600, '2025-12-31': 9000}}),
    b: done('2025-06-01', {activity: {'2026-07-01': 2400}}),
  };
  const reviews = [{bookId: 'a', rating: 4, review: '', createdAt: '2026-02-02T00:00:00Z', updatedAt: '2026-02-02T00:00:00Z'}, {bookId: 'b', rating: 5, review: 'Loved it', createdAt: '2025-06-02T00:00:00Z', updatedAt: '2026-03-01T00:00:00Z'}];
  const review = yearInReview({records, bookOf, reviews, badges: [{id: 'first-book', earnedAt: '2025-06-01'}, {id: 'streak-3', earnedAt: '2026-02-01'}], year: 2026});
  assert.deepEqual(review.finished, ['a']);
  assert.equal(review.totalSeconds, 4200);
  assert.equal(review.busiestMonth, 6);
  assert.equal(review.longestStreak, 3);
  assert.equal(review.activeDays, 4);
  assert.equal(review.topCollection, 'Science');
  assert.deepEqual(review.favourite, {bookId: 'a', rating: 4});
  assert.equal(review.ratings, 1);
  assert.equal(review.reviewsWritten, 0);
  assert.deepEqual(review.badges, ['streak-3']);
  assert.equal(secondsRead(records.a, '2025'), 9000);
});

test('badges are earned on the day each milestone was reached', () => {
  const records = {
    a: done('2026-01-05', {completedAt: '2026-01-05T12:30:00.000Z', activity: {'2026-01-01': 60, '2026-01-02': 60, '2026-01-03': 60}}),
    b: done('2026-01-06'), c: done('2026-01-07'), d: done('2026-01-08'),
    e: done('2026-01-09', {completedAt: '2026-01-09T12:15:00.000Z'}),
  };
  const reviews = [1, 2, 3, 4, 5].map(day => ({bookId: 'a', rating: 4, review: '', createdAt: `2026-02-0${day}T10:00:00Z`, updatedAt: ''}));
  const badges = earnedBadges({records, bookOf, reviews, goal: {year: 2026, books: 2}, paths: [{bookIds: ['a', 'c']}, {bookIds: ['a', 'z']}], // Local hours are set by the test, so it passes in any time zone.
    hour: iso => ({'12:30': 23, '12:15': 6})[iso.slice(11, 16)] ?? 12});
  const on = Object.fromEntries(badges.map(badge => [badge.id, badge.earnedAt]));
  assert.deepEqual(on, {
    'streak-3': '2026-01-03', 'first-book': '2026-01-05', 'night-owl': '2026-01-05', goal: '2026-01-06', path: '2026-01-07',
    'books-5': '2026-01-09', explorer: '2026-01-09', 'early-bird': '2026-01-09', 'first-review': '2026-02-01', helpful: '2026-02-05',
  });
  assert.deepEqual(badges.map(badge => badge.earnedAt), [...badges.map(badge => badge.earnedAt)].sort());
  for (const badge of badges) assert.ok(BADGES.some(item => item.id === badge.id));
  assert.deepEqual(earnedBadges({}), []);
});
