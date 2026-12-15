import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createLibraryServer } from '../server/library-server.mjs';
import { samplePdf } from './library-fixtures.mjs';
import { cleanSeries, cleanTags, nextInSeries, splitTags } from '../lib/book-metadata.mjs';
import { becauseYouRead, cleanSearchMiss, newArrivals, popularBooks, surprise, topRated } from '../lib/discovery.mjs';
import { cleanList, pathProgress, pathTotals } from '../lib/lists.mjs';
import { NOTICE_TEXT, cleanFollow, cleanRecommendation } from '../lib/notifications.mjs';
import { localDate } from '../lib/reading-activity.mjs';

test('series, tags, discovery, list and notice rules', () => {
  assert.deepEqual(cleanSeries('  The  Foundation ', '2'), { series: 'The Foundation', seriesIndex: 2 });
  assert.deepEqual(cleanSeries('', 3), { series: null, seriesIndex: null }, 'an empty series clears the number too');
  assert.deepEqual(cleanSeries('Kata', 1.5), { series: 'Kata', seriesIndex: 1.5 });
  assert.throws(() => cleanSeries('Kata', 1.25), /one decimal/);
  assert.deepEqual(cleanTags(['Lean', ' lean ', 'Kaizen', '']), ['Lean', 'Kaizen']);
  assert.throws(() => cleanTags(Array.from({ length: 11 }, (_, index) => 'tag ' + index)), /at most 10/);
  assert.deepEqual(splitTags('lean, kaizen; safety\n'), ['lean', 'kaizen', 'safety']);
  const series = [{ id: 'c', title: 'Third', series: 'S', seriesIndex: 3 }, { id: 'a', title: 'First', series: 'S', seriesIndex: 1 }, { id: 'b', title: 'Second', series: 's', seriesIndex: 2 }];
  assert.equal(nextInSeries(series, series[1]).id, 'b');
  assert.equal(nextInSeries(series, series[0]), null);

  const today = '2026-12-09';
  const books = [{ id: 'old', title: 'Old', addedAt: '2000-01-01T00:00:00.000Z' }, { id: 'new', title: 'New', addedAt: '2026-11-30T00:00:00.000Z' }, { id: 'mine', title: 'Mine', addedAt: '2026-12-01T00:00:00.000Z', personal: true }];
  assert.deepEqual(newArrivals(books, today).map(book => book.id), ['new'], 'only books really added in the last 60 days, never personal files');
  assert.deepEqual(topRated([{ id: 'x', title: 'X', rating: { average: 5, count: 2 } }, { id: 'y', title: 'Y', rating: { average: 4, count: 3 } }]).map(book => book.id), ['y']);
  const record = (day, extra = {}) => ({ started: true, activity: { [day]: 300 }, ...extra });
  const rows = [
    { userId: 'u1', bookId: 'x', record: record('2026-12-01') }, { userId: 'u2', bookId: 'x', record: record('2026-12-02') },
    { userId: 'u3', bookId: 'y', record: record('2026-12-03') }, { userId: 'u4', bookId: 'z', record: record('2026-10-01') }, { userId: 'u5', bookId: 'z', record: record('2026-10-01') },
  ];
  assert.deepEqual(popularBooks(rows, today), [{ id: 'x', readers: 2 }], 'one reader is not enough, and October is outside the month');
  const coRows = ['p', 'q', 'r'].flatMap(person => [{ userId: person, bookId: 'x', record: { started: true } }, { userId: person, bookId: 'y', record: { started: true } }])
    .concat([{ userId: 's', bookId: 'x', record: { started: true } }, { userId: 's', bookId: 'z', record: { started: true } }, { userId: 'me', bookId: 'x', record: { started: true, lastReadAt: '2026-12-08' } }]);
  assert.deepEqual(becauseYouRead(coRows, 'me'), { basis: 'x', ids: ['y'] }, 'z has only one reader in common');
  assert.equal(becauseYouRead(coRows.filter(row => row.userId !== 'r'), 'me'), null, 'two people in common are not enough');
  assert.equal(becauseYouRead([...coRows, { userId: 'me', bookId: 'y', record: { started: true } }], 'me')?.ids.includes('y') ?? false, false, 'books already started are not suggested');
  assert.equal(cleanSearchMiss('  Toyota   KATA '), 'toyota kata');
  assert.equal(cleanSearchMiss('a'), null);
  assert.equal(surprise([{ id: 'a' }, { id: 'b' }], { a: { started: true } }, () => 0.99).id, 'b', 'prefers books not started');

  assert.deepEqual(cleanList({ title: '  Lean  reading ', bookIds: ['a', 'b', 'a'], shared: true }), { title: 'Lean reading', description: '', bookIds: ['a', 'b'], shared: true });
  assert.throws(() => cleanList({ title: '' }), /name/);
  assert.throws(() => cleanList({ title: 'Path', bookIds: Array.from({ length: 31 }, (_, index) => 'b' + index) }, 'path'), /30 books/);
  assert.deepEqual(cleanList({ title: 'Path', featured: true }, 'path'), { title: 'Path', description: '', bookIds: [], published: false, featured: false }, 'only a published path can be featured');
  assert.deepEqual(pathProgress(['a', 'b', 'c'], { a: { completed: true } }), { finished: 1, total: 3, next: 'b', percent: 33, done: false });
  assert.deepEqual(pathTotals(['a', 'b'], [{ userId: 'u1', bookId: 'a', record: { started: true, completed: true } }, { userId: 'u1', bookId: 'b', record: { completed: true } }, { userId: 'u2', bookId: 'a', record: { started: true } }, { userId: 'u3', bookId: 'z', record: { completed: true } }]), { started: 2, finished: 1 });

  assert.deepEqual(cleanFollow({ kind: 'author', value: ' Henry Ford ' }), { kind: 'author', value: 'Henry Ford' });
  assert.throws(() => cleanFollow({ kind: 'reader', value: 'x' }), /author or a collection/);
  assert.deepEqual(cleanRecommendation({ employeeId: ' emp-b ', bookId: 'book-1', note: ' Read chapter 3 ' }), { employeeId: 'EMP-B', bookId: 'book-1', note: 'Read chapter 3' });
  assert.throws(() => cleanRecommendation({ employeeId: 'EMP-B', bookId: 'book-1', note: 'x'.repeat(281) }), /280/);
});

test('discovery, lists, learning paths, notices and settings on the server', async t => {
  const directory = mkdtempSync(join(tmpdir(), 'toyota-discovery-test-'));
  const app = await createLibraryServer({ sqlitePath: join(directory, 'library.sqlite'), adminId: 'DISC-ADMIN', adminPin: 'disc-admin-passphrase', adminName: 'Lena Librarian', production: false, ebookConvert: false, lendingSettleMs: 0, discoveryCacheMs: 0 });
  await new Promise(resolve => app.server.listen(0, '127.0.0.1', resolve));
  const base = 'http://127.0.0.1:' + app.server.address().port;
  const request = async (path, { cookie, body, raw, ...init } = {}) => {
    const response = await fetch(base + path, { ...init, headers: { ...(cookie ? { cookie } : {}), ...(body !== undefined && !raw ? { 'content-type': 'application/json' } : {}) }, body: body === undefined ? undefined : raw ? body : JSON.stringify(body) });
    const type = response.headers.get('content-type') || '';
    return { status: response.status, data: type.includes('json') ? await response.json() : Buffer.from(await response.arrayBuffer()), cookie: response.headers.get('set-cookie')?.split(';')[0] };
  };
  const signIn = async (employeeId, pin) => (await request('/api/session', { method: 'POST', body: { employeeId, pin } })).cookie;
  const today = localDate();
  const reading = (cookie, bookId, change = {}) => request(`/api/reading/${bookId}`, { method: 'PUT', cookie, body: { expectedVersion: 0, mutationId: 'read-' + bookId + Math.random(), record: { page: 1, total: 0, percent: 0, cfi: '', started: true, completed: false, favorite: false, notes: '', bookmarks: [], version: 0, activity: { [today]: 300 }, ...change } } });
  try {
    const admin = await signIn('DISC-ADMIN', 'disc-admin-passphrase');
    const people = [['EMP-A', 'Asha Rao'], ['EMP-B', 'Bala Iyer'], ['EMP-C', 'Chitra N'], ['EMP-D', 'Dev K'], ['EMP-E', 'Esha M']];
    await request('/api/admin/employees', { method: 'POST', cookie: admin, body: { employees: people.map(([employeeId, name]) => ({ employeeId, name, pin: 'reader-passphrase-' + employeeId })) } });
    const [a, b, c, d, e] = await Promise.all(people.map(([id]) => signIn(id, 'reader-passphrase-' + id)));
    const uploaded = (await request('/api/admin/books?filename=Team%20Handbook.pdf', { method: 'POST', cookie: admin, raw: true, body: samplePdf() })).data.book;
    const builtIn = (await request('/api/library/built-in')).data.books, [x, y, z] = builtIn;

    await t.test('series and tags are edited with the book and appear in the catalogue', async () => {
      const edit = body => request(`/api/admin/books/${uploaded.id}`, { method: 'PUT', cookie: admin, body: { title: uploaded.title, author: uploaded.author, category: 'Quality', description: '', language: 'en', ...body } });
      assert.equal((await edit({ tags: Array.from({ length: 11 }, (_, index) => 'tag ' + index) })).status, 400);
      assert.equal((await edit({ series: 'Handbooks', seriesIndex: 1.25 })).status, 400);
      assert.equal((await edit({ series: 'Handbooks', seriesIndex: 2, tags: ['Lean', 'lean', 'Safety'] })).status, 200);
      const book = (await request('/api/catalog', { cookie: a })).data.books.find(entry => entry.id === uploaded.id);
      assert.deepEqual([book.series, book.seriesIndex, book.tags], ['Handbooks', 2, ['Lean', 'Safety']]);
      // Saving without the fields keeps them.
      await edit({});
      assert.deepEqual((await request('/api/catalog', { cookie: a })).data.books.find(entry => entry.id === uploaded.id).tags, ['Lean', 'Safety']);
      const log = (await request('/api/admin/activity', { cookie: admin })).data.entries ?? [];
      assert.ok(log.some(entry => entry.action === 'book.edit' && /series, tags/.test(entry.detail)), 'the activity log names the change');
    });

    await t.test('followers hear about new books; notices can be marked as read', async () => {
      assert.deepEqual((await request('/api/follows', { method: 'POST', cookie: a, body: { kind: 'author', value: 'Mike Rother' } })).data.follows, [{ kind: 'author', value: 'Mike Rother' }]);
      await request('/api/follows', { method: 'POST', cookie: b, body: { kind: 'collection', value: 'Quality & lean' } });
      assert.equal((await request('/api/follows', { method: 'POST', cookie: a, body: { kind: 'reader', value: 'x' } })).status, 400);
      const added = await request('/api/admin/lending/print', { method: 'POST', cookie: admin, body: { title: 'Toyota Kata', author: 'Mike Rother', category: 'Quality & lean', copies: 1, loanDays: 14, location: 'Plant library' } });
      assert.equal(added.status, 201);
      const forA = (await request('/api/notifications', { cookie: a })).data, forB = (await request('/api/notifications', { cookie: b })).data;
      assert.equal(forA.unread, 1);
      assert.deepEqual([forA.notices[0].kind, forA.notices[0].title, forA.notices[0].vars.title, forA.notices[0].bookId], ['new-book', NOTICE_TEXT.newByAuthor, 'Toyota Kata', added.data.id]);
      assert.equal(forB.notices[0].title, NOTICE_TEXT.newInCollection);
      assert.equal((await request('/api/notifications', { cookie: c })).data.unread, 0, 'people who follow nothing hear nothing');
      assert.equal((await request('/api/notifications/read', { method: 'POST', cookie: a, body: { ids: 'all' } })).data.unread, 0);
      assert.deepEqual((await request('/api/follows/remove', { method: 'POST', cookie: a, body: { kind: 'author', value: 'Mike Rother' } })).data.follows, []);
    });

    await t.test('employees recommend books to colleagues, within a daily limit', async () => {
      assert.equal((await request('/api/recommendations', { method: 'POST', cookie: a, body: { employeeId: 'emp-a', bookId: x.id } })).status, 400, 'not to yourself');
      assert.equal((await request('/api/recommendations', { method: 'POST', cookie: a, body: { employeeId: 'NOBODY', bookId: x.id } })).status, 404);
      assert.equal((await request('/api/recommendations', { method: 'POST', cookie: a, body: { employeeId: 'emp-c', bookId: x.id, note: 'Chapter 3 is about flow.' } })).status, 200);
      const notice = (await request('/api/notifications', { cookie: c })).data.notices[0];
      assert.deepEqual([notice.kind, notice.vars.from, notice.vars.title, notice.vars.note], ['recommend', 'Asha R.', x.title, 'Chapter 3 is about flow.']);
      for (let sent = 1; sent < 20; sent++) await request('/api/recommendations', { method: 'POST', cookie: a, body: { employeeId: 'EMP-D', bookId: x.id } });
      assert.equal((await request('/api/recommendations', { method: 'POST', cookie: a, body: { employeeId: 'EMP-D', bookId: x.id } })).status, 429);
    });

    await t.test('lists are private until shared, and colleagues see the owner by first name', async () => {
      const made = await request('/api/lists', { method: 'POST', cookie: a, body: { title: 'Lean reading', bookIds: [x.id, uploaded.id] } });
      assert.equal(made.status, 201);
      const id = made.data.id;
      assert.equal((await request(`/api/lists/${id}`, { cookie: b })).status, 404, 'private lists are not visible');
      await request(`/api/lists/${id}`, { method: 'PUT', cookie: a, body: { title: 'Lean reading', bookIds: [x.id, uploaded.id], shared: true } });
      const seen = (await request(`/api/lists/${id}`, { cookie: b })).data.list;
      assert.deepEqual([seen.owner, seen.mine, seen.bookIds], ['Asha R.', false, [x.id, uploaded.id]]);
      assert.equal((await request(`/api/lists/${id}`, { method: 'PUT', cookie: b, body: { title: 'Mine now' } })).status, 404, 'only the owner can change a list');
      let lists = (await request(`/api/lists/${id}/books`, { method: 'POST', cookie: a, body: { bookId: y.id } })).data.lists;
      assert.deepEqual(lists[0].bookIds, [x.id, uploaded.id, y.id]);
      lists = (await request(`/api/lists/${id}/books`, { method: 'POST', cookie: a, body: { bookId: x.id, add: false } })).data.lists;
      assert.deepEqual(lists[0].bookIds, [uploaded.id, y.id]);
      assert.equal((await request(`/api/lists/${id}/books`, { method: 'POST', cookie: a, body: { bookId: 'no-such-book' } })).status, 400);
      for (let count = 1; count < 20; count++) await request('/api/lists', { method: 'POST', cookie: a, body: { title: 'List ' + count } });
      assert.equal((await request('/api/lists', { method: 'POST', cookie: a, body: { title: 'One too many' } })).status, 409);
      assert.equal((await request(`/api/lists/${id}`, { method: 'DELETE', cookie: a })).status, 200);
      assert.equal((await request(`/api/lists/${id}`, { cookie: b })).status, 404);
    });

    await t.test('learning paths: drafts stay hidden, featuring one tells employees, and administrators see totals only', async () => {
      const draft = await request('/api/admin/paths', { method: 'POST', cookie: admin, body: { title: 'New joiner essentials', bookIds: [x.id, y.id] } });
      assert.equal(draft.status, 201);
      assert.equal((await request(`/api/lists/${draft.data.id}`, { cookie: e })).status, 404);
      assert.deepEqual((await request('/api/paths', { cookie: e })).data.paths, []);
      assert.equal((await request('/api/admin/paths', { cookie: a })).status, 403);
      await request(`/api/admin/paths/${draft.data.id}`, { method: 'PUT', cookie: admin, body: { title: 'New joiner essentials', bookIds: [x.id, y.id], published: true, featured: true } });
      assert.deepEqual((await request('/api/paths', { cookie: e })).data.paths.map(path => [path.title, path.featured]), [['New joiner essentials', true]]);
      assert.equal((await request('/api/notifications', { cookie: e })).data.notices[0].title, NOTICE_TEXT.path);
      await reading(e, x.id, { completed: true });await reading(e, y.id, { completed: true });await reading(d, x.id);
      const totals = (await request('/api/admin/paths', { cookie: admin })).data.paths[0].totals;
      assert.deepEqual(totals, { started: 2, finished: 1 });
      assert.equal((await request(`/api/admin/paths/${draft.data.id}`, { method: 'DELETE', cookie: admin })).status, 200);
      const actions = ((await request('/api/admin/activity', { cookie: admin })).data.entries ?? []).map(entry => entry.action);
      for (const action of ['path.create', 'path.update', 'path.delete']) assert.ok(actions.includes(action), action);
    });

    await t.test('popular books and "because you read" need enough readers in common', async () => {
      // C, D and E have all read x and y (d and e read x above); A has read x only.
      for (const cookie of [c, d, e]) { await reading(cookie, x.id); await reading(cookie, y.id); }
      await reading(b, z.id);
      await reading(a, x.id);
      const seen = (await request(`/api/discover?today=${today}`, { cookie: a })).data;
      assert.ok(seen.popular.some(item => item.id === x.id && item.readers >= 4));
      assert.ok(!seen.popular.some(item => item.id === z.id), 'a book with one reader is not shown');
      assert.deepEqual(seen.because, { basis: x.id, ids: [y.id] });
      assert.equal((await request(`/api/discover?today=${today}`, { cookie: b })).data.because, null, 'nobody else read what B read');
    });

    await t.test('searches that found nothing are counted without names', async () => {
      for (const cookie of [a, b, b]) await request('/api/search-misses', { method: 'POST', cookie, body: { query: ' Toyota  Kata ' } });
      await request('/api/search-misses', { method: 'POST', cookie: c, body: { query: 'x' } });
      const searches = (await request('/api/admin/search-misses', { cookie: admin })).data.searches;
      assert.deepEqual(searches.map(item => [item.query, item.count]), [['toyota kata', 3]]);
      assert.deepEqual(Object.keys(searches[0]).sort(), ['count', 'lastAt', 'query']);
      assert.deepEqual((await request('/api/admin/search-misses/dismiss', { method: 'POST', cookie: admin, body: { query: 'toyota kata' } })).data.searches, []);
      // An administrator turns a search into a suggestion, past their own limit of open suggestions.
      for (const query of ['lean thinking', 'gemba walks', 'the goal', 'kaizen express', 'learning to see', 'the machine that changed the world']) await request('/api/search-misses', { method: 'POST', cookie: d, body: { query } });
      for (const query of ['lean thinking', 'gemba walks', 'the goal', 'kaizen express', 'learning to see', 'the machine that changed the world']) {
        const made = await request('/api/admin/search-misses/suggest', { method: 'POST', cookie: admin, body: { query } });
        assert.equal(made.status, 200, query);
      }
      const suggested = (await request('/api/admin/suggestions', { cookie: admin })).data.suggestions.find(item => item.title === 'Kaizen express');
      assert.equal(suggested?.reason, 'Searched 1 time without a result.');
      assert.equal((await request('/api/admin/search-misses', { cookie: admin })).data.searches.length, 0, 'suggested searches leave the list');
      assert.equal((await request('/api/admin/search-misses/suggest', { method: 'POST', cookie: admin, body: { query: 'kaizen express' } })).status, 404);
      assert.equal((await request('/api/admin/search-misses/suggest', { method: 'POST', cookie: a, body: { query: 'kaizen express' } })).status, 403);
      assert.ok(((await request('/api/admin/activity', { cookie: admin })).data.entries ?? []).some(entry => entry.action === 'suggestion.add'));
    });

    await t.test('answered suggestions and copies set aside appear in notices', async () => {
      const suggestion = (await request('/api/suggestions', { method: 'POST', cookie: c, body: { title: 'Lean Thinking' } })).data.suggestions[0];
      await request(`/api/admin/suggestions/${suggestion.id}`, { method: 'PUT', cookie: admin, body: { status: 'ordered', response: 'On its way.' } });
      const notice = (await request('/api/notifications', { cookie: c })).data.notices[0];
      assert.deepEqual([notice.kind, notice.vars.title, notice.vars.status], ['suggestion', 'Lean Thinking', 'ordered']);
      const kata = (await request('/api/catalog', { cookie: b })).data.books.find(book => book.title === 'Toyota Kata');
      const held = (await request('/api/loans', { method: 'POST', cookie: d, body: { bookId: kata.id } })).data.loans[0];
      await request('/api/loans', { method: 'POST', cookie: b, body: { bookId: kata.id } });
      await request(`/api/loans/${held.id}/cancel`, { method: 'POST', cookie: d, body: {} });
      const ready = (await request('/api/notifications', { cookie: b })).data.notices.find(item => item.kind === 'ready');
      assert.deepEqual([ready?.title, ready?.vars.title], [NOTICE_TEXT.readyPrint, 'Toyota Kata']);
    });

    await t.test('the interface language and reading settings are saved with the account', async () => {
      assert.equal((await request('/api/account/settings', { method: 'PUT', cookie: a, body: { locale: 'fr' } })).status, 400);
      assert.equal((await request('/api/account/settings', { method: 'PUT', cookie: a, body: { readerSettings: { font: 'comic' } } })).status, 400);
      const saved = (await request('/api/account/settings', { method: 'PUT', cookie: a, body: { locale: 'kn', readerSettings: { font: 'dyslexic', spacing: 3 } } })).data.user;
      assert.equal(saved.locale, 'kn');
      assert.deepEqual(saved.readerSettings, { font: 'dyslexic', spacing: 3, margins: 2, justify: false, ruler: false, spread: true });
      assert.equal((await request('/api/session', { cookie: a })).data.user.locale, 'kn');
    });
  } finally {
    await app.close();
    rmSync(directory, { recursive: true, force: true });
  }
});
