import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createLibraryServer } from '../server/library-server.mjs';
import { samplePdf } from './library-fixtures.mjs';
import { cleanGoal, cleanReview, cleanSuggestion, cleanSuggestionUpdate, finishedIn, goalProgress, reviewerName } from '../lib/feedback.mjs';

test('feedback rules', () => {
  assert.deepEqual(cleanReview({ rating: '4', review: '  Clear and\n\n\n\nuseful.  ' }), { rating: 4, review: 'Clear and\n\nuseful.' });
  assert.throws(() => cleanReview({ rating: 0 }), /1 to 5 stars/);
  assert.throws(() => cleanReview({ rating: 3, review: 'x'.repeat(2001) }), /under 2000/);
  assert.deepEqual(cleanSuggestion({ title: ' Toyota  Kata ', author: 'Mike Rother', link: 'https://example.com/kata' }), { title: 'Toyota Kata', author: 'Mike Rother', reason: '', link: 'https://example.com/kata' });
  assert.throws(() => cleanSuggestion({ title: '' }), /Add the title/);
  assert.throws(() => cleanSuggestion({ title: 'Kata', link: 'javascript:alert(1)' }), /http/);
  assert.throws(() => cleanSuggestionUpdate({ status: 'lost' }), /Choose a status/);
  assert.deepEqual(cleanGoal({ books: '12' }), { books: 12 });
  assert.throws(() => cleanGoal({ books: 366 }), /from 1 to 365/);
  assert.equal(reviewerName('Lena  Librarian'), 'Lena L.');
  assert.equal(reviewerName('Prince'), 'Prince');
  const records = { a: { completed: true, completedAt: '2026-03-01T10:00:00.000Z' }, b: { completed: true, lastReadAt: '2026-11-02T10:00:00.000Z' }, c: { completed: true, completedAt: '2025-12-31T10:00:00.000Z' }, d: { completed: false, lastReadAt: '2026-05-01T10:00:00.000Z' } };
  assert.equal(finishedIn(records, 2026), 2, 'older completions without a time fall back to the last reading time');
  assert.deepEqual(goalProgress(12, 6, new Date('2026-07-02T12:00:00.000Z')), { goal: 12, finished: 6, percent: 50, ahead: 0, done: false });
  assert.equal(goalProgress(null, 3), null);
});

test('ratings, reviews, suggestions, goals and borrowing history on the server', async t => {
  const directory = mkdtempSync(join(tmpdir(), 'toyota-feedback-test-'));
  const app = await createLibraryServer({ sqlitePath: join(directory, 'library.sqlite'), adminId: 'FEED-ADMIN', adminPin: 'feed-admin-passphrase', adminName: 'Lena Librarian', production: false, ebookConvert: false, lendingSettleMs: 0 });
  await new Promise(resolve => app.server.listen(0, '127.0.0.1', resolve));
  const base = 'http://127.0.0.1:' + app.server.address().port;
  const request = async (path, { cookie, body, raw, ...init } = {}) => {
    const response = await fetch(base + path, { ...init, headers: { ...(cookie ? { cookie } : {}), ...(body !== undefined && !raw ? { 'content-type': 'application/json' } : {}) }, body: body === undefined ? undefined : raw ? body : JSON.stringify(body) });
    const type = response.headers.get('content-type') || '';
    return { status: response.status, data: type.includes('json') ? await response.json() : Buffer.from(await response.arrayBuffer()), cookie: response.headers.get('set-cookie')?.split(';')[0] };
  };
  const signIn = async (employeeId, pin) => (await request('/api/session', { method: 'POST', body: { employeeId, pin } })).cookie;
  try {
    const admin = await signIn('FEED-ADMIN', 'feed-admin-passphrase');
    await request('/api/admin/employees', { method: 'POST', cookie: admin, body: { employees: [{ employeeId: 'EMP-A', name: 'Asha Rao', pin: 'reader-passphrase-a' }, { employeeId: 'EMP-B', name: 'Bala Iyer', pin: 'reader-passphrase-b' }] } });
    const a = await signIn('EMP-A', 'reader-passphrase-a'), b = await signIn('EMP-B', 'reader-passphrase-b');
    const book = (await request('/api/admin/books?filename=Team%20Handbook.pdf', { method: 'POST', cookie: admin, raw: true, body: samplePdf() })).data.book;

    await t.test('employees rate and review books; colleagues see first names and the average', async () => {
      assert.equal((await request(`/api/books/${book.id}/review`, { method: 'PUT', cookie: a, body: { rating: 0 } })).status, 400);
      assert.equal((await request(`/api/books/missing-book/review`, { method: 'PUT', cookie: a, body: { rating: 3 } })).status, 404);
      const first = await request(`/api/books/${book.id}/review`, { method: 'PUT', cookie: a, body: { rating: 4, review: 'Short and practical.' } });
      assert.equal(first.status, 200);
      assert.deepEqual(first.data.summary, { average: 4, count: 1 });
      await request(`/api/books/${book.id}/review`, { method: 'PUT', cookie: b, body: { rating: 1 } });
      const seen = (await request(`/api/books/${book.id}/reviews`, { cookie: b })).data;
      assert.deepEqual(seen.summary, { average: 2.5, count: 2 });
      assert.deepEqual(seen.reviews.map(review => [review.name, review.rating, review.review, review.mine]), [['Asha R.', 4, 'Short and practical.', false]], 'ratings without text are counted but not listed');
      assert.deepEqual(seen.mine, { rating: 1, review: '', hidden: false });
      assert.deepEqual((await request('/api/catalog', { cookie: b })).data.books.find(entry => entry.id === book.id).rating, { average: 2.5, count: 2 });
      // Changing a rating replaces it.
      await request(`/api/books/${book.id}/review`, { method: 'PUT', cookie: b, body: { rating: 3, review: 'Good for new joiners.' } });
      assert.deepEqual((await request(`/api/books/${book.id}/reviews`, { cookie: a })).data.summary, { average: 3.5, count: 2 });
    });

    await t.test('guests see ratings of built-in books, but not the reviews', async () => {
      await request('/api/books/my-life-and-work/review', { method: 'PUT', cookie: a, body: { rating: 5, review: 'A classic.' } });
      const guest = (await request('/api/library/built-in')).data.books.find(entry => entry.id === 'my-life-and-work');
      assert.deepEqual(guest.rating, { average: 5, count: 1 });
      assert.equal((await request('/api/books/my-life-and-work/reviews')).status, 401);
    });

    await t.test('administrators can hide a review; the author still sees it, marked hidden', async () => {
      assert.equal((await request('/api/admin/reviews', { cookie: a })).status, 403);
      const listed = (await request('/api/admin/reviews', { cookie: admin })).data.reviews;
      const target = listed.find(review => review.bookId === book.id && review.employee === 'Asha Rao (EMP-A)');
      assert.ok(target);
      assert.equal((await request(`/api/admin/reviews/${book.id}/${target.userId}`, { method: 'PUT', cookie: admin, body: { hidden: true } })).status, 200);
      const colleague = (await request(`/api/books/${book.id}/reviews`, { cookie: b })).data;
      assert.deepEqual(colleague.summary, { average: 3, count: 1 });
      assert.equal(colleague.reviews.some(review => review.name === 'Asha R.'), false);
      const author = (await request(`/api/books/${book.id}/reviews`, { cookie: a })).data;
      assert.equal(author.mine.hidden, true);
      assert.equal(author.reviews.find(review => review.mine).hidden, true);
      // Editing keeps the administrator's decision.
      await request(`/api/books/${book.id}/review`, { method: 'PUT', cookie: a, body: { rating: 5, review: 'Edited.' } });
      assert.equal((await request(`/api/books/${book.id}/reviews`, { cookie: a })).data.mine.hidden, true);
      assert.equal((await request(`/api/books/${book.id}/review`, { method: 'DELETE', cookie: a })).data.mine, null);
    });

    await t.test('employees suggest books; the library answers and the employee is told', async () => {
      assert.equal((await request('/api/suggestions', { method: 'POST', cookie: a, body: { title: '' } })).status, 400);
      const made = await request('/api/suggestions', { method: 'POST', cookie: a, body: { title: 'Toyota Kata', author: 'Mike Rother', reason: 'For our improvement team.', link: 'https://example.com/kata' } });
      assert.equal(made.status, 201);
      assert.equal(made.data.suggestions[0].status, 'new');
      assert.equal((await request('/api/suggestions', { method: 'POST', cookie: a, body: { title: 'toyota kata' } })).status, 409, 'one open suggestion per title');
      await request('/api/suggestions', { method: 'POST', cookie: b, body: { title: 'Toyota Kata' } });
      assert.equal((await request('/api/admin/suggestions', { cookie: b })).status, 403);
      const queue = (await request('/api/admin/suggestions', { cookie: admin })).data.suggestions;
      assert.equal(queue.length, 2);
      assert.ok(queue.every(item => item.askers === 2), 'each suggestion shows how many people asked for the title');
      const mine = queue.find(item => item.employee === 'Asha Rao (EMP-A)');
      assert.equal((await request(`/api/admin/suggestions/${mine.id}`, { method: 'PUT', cookie: admin, body: { status: 'added', response: 'Added to Continuous improvement.', bookId: book.id } })).status, 200);
      const told = (await request('/api/suggestions', { cookie: a })).data.suggestions[0];
      assert.deepEqual([told.status, told.response, told.bookId, told.notified], ['added', 'Added to Continuous improvement.', book.id, false]);
      assert.equal((await request(`/api/suggestions/${told.id}/seen`, { method: 'POST', cookie: a })).data.suggestions[0].notified, true);
      assert.equal((await request(`/api/suggestions/${told.id}`, { method: 'DELETE', cookie: a })).status, 409, 'answered suggestions stay');
      const pending = (await request('/api/suggestions', { cookie: b })).data.suggestions[0];
      assert.equal((await request(`/api/suggestions/${pending.id}`, { method: 'DELETE', cookie: a })).status, 404, 'only the author can withdraw it');
      assert.deepEqual((await request(`/api/suggestions/${pending.id}`, { method: 'DELETE', cookie: b })).data.suggestions, []);
    });

    await t.test('a yearly reading goal can be set, changed and removed', async () => {
      assert.deepEqual((await request('/api/goal?year=2026', { cookie: a })).data.goal, { year: 2026, books: null });
      assert.equal((await request('/api/goal?year=2026', { method: 'PUT', cookie: a, body: { books: 400 } })).status, 400);
      assert.deepEqual((await request('/api/goal?year=2026', { method: 'PUT', cookie: a, body: { books: 12 } })).data.goal, { year: 2026, books: 12 });
      assert.equal((await request('/api/goal?year=2026', { cookie: b })).data.goal.books, null, 'goals are personal');
      assert.equal((await request('/api/goal?year=2026', { method: 'PUT', cookie: a, body: { books: 0 } })).data.goal.books, null);
    });

    await t.test('finishing a book records when it was finished', async () => {
      const record = { page: 3, total: 3, percent: 100, cfi: '', started: true, completed: true, completedAt: '2026-12-09T08:00:00.000Z', favorite: false, notes: '', bookmarks: [] };
      assert.equal((await request(`/api/reading/${book.id}`, { method: 'PUT', cookie: a, body: { expectedVersion: 0, mutationId: 'finish-1', record } })).status, 200);
      assert.equal((await request('/api/profile', { cookie: a })).data.records[book.id].completedAt, '2026-12-09T08:00:00.000Z');
      await request(`/api/reading/${book.id}`, { method: 'PUT', cookie: a, body: { expectedVersion: 1, mutationId: 'finish-2', record: { ...record, completed: false } } });
      assert.equal((await request('/api/profile', { cookie: a })).data.records[book.id].completedAt, undefined, 'a book marked unfinished loses its finish time');
    });

    await t.test('past loans appear in the borrowing history', async () => {
      await request(`/api/admin/lending/${book.id}`, { method: 'PUT', cookie: admin, body: { copies: 1, loanDays: 14 } });
      await request('/api/loans', { method: 'POST', cookie: a, body: { bookId: book.id } });
      const loan = (await request('/api/loans', { cookie: a })).data.loans[0];
      await request(`/api/loans/${loan.id}/return`, { method: 'POST', cookie: a });
      const history = (await request('/api/loans/history', { cookie: a })).data.history;
      assert.deepEqual(history.map(item => [item.title, item.status, item.available]), [['Team Handbook', 'returned', true]]);
      assert.deepEqual((await request('/api/loans/history', { cookie: b })).data.history, []);
    });

    await t.test('moderation and answers appear in the activity log', async () => {
      const actions = (await request('/api/admin/activity?limit=100', { cookie: admin })).data.entries.map(entry => entry.action);
      for (const action of ['review.hide', 'suggestion.update']) assert.ok(actions.includes(action), action);
    });
  } finally {
    await app.close();
    rmSync(directory, { recursive: true, force: true });
  }
});
