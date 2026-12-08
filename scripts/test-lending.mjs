import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createLibraryServer } from '../server/library-server.mjs';
import { samplePdf } from './library-fixtures.mjs';
import { cleanLendingPolicy, describeLoan } from '../lib/lending.mjs';

test('lending policy rules', () => {
  assert.deepEqual(cleanLendingPolicy({ copies: '3', loanDays: 14, location: '  Plant  library ', licence: 'Bought 2026' }, 'digital'), { kind: 'digital', copies: 3, loanDays: 14, location: 'Plant library', licence: 'Bought 2026' });
  assert.throws(() => cleanLendingPolicy({ copies: 0, loanDays: 14 }, 'digital'), /Copies must be a whole number/);
  assert.throws(() => cleanLendingPolicy({ copies: 1, loanDays: 91 }, 'digital'), /loan period/);
  assert.throws(() => cleanLendingPolicy({ copies: 1, loanDays: 7 }, 'print'), /where the printed copies are kept/);
  assert.match(describeLoan({ status: 'waiting', position: 2 }), /number 2 in line/);
  assert.match(describeLoan({ status: 'ready', dueAt: '2026-12-10T00:00:00.000Z' }, { lending: { location: 'Desk A' } }), /Ready to collect at Desk A/);
});

test('lending on the server', async t => {
  const directory = mkdtempSync(join(tmpdir(), 'toyota-lending-test-'));
  const app = await createLibraryServer({ sqlitePath: join(directory, 'library.sqlite'), adminId: 'LEND-ADMIN', adminPin: 'lend-admin-passphrase', adminName: 'Lena Librarian', production: false, ebookConvert: false, lendingSettleMs: 0 });
  await new Promise(resolve => app.server.listen(0, '127.0.0.1', resolve));
  const base = 'http://127.0.0.1:' + app.server.address().port;
  const request = async (path, { cookie, body, raw, ...init } = {}) => {
    const response = await fetch(base + path, { ...init, headers: { ...(cookie ? { cookie } : {}), ...(body !== undefined && !raw ? { 'content-type': 'application/json' } : {}) }, body: body === undefined ? undefined : raw ? body : JSON.stringify(body) });
    const type = response.headers.get('content-type') || '';
    return { status: response.status, data: type.includes('json') ? await response.json() : Buffer.from(await response.arrayBuffer()), cookie: response.headers.get('set-cookie')?.split(';')[0] };
  };
  const signIn = async (employeeId, pin) => (await request('/api/session', { method: 'POST', body: { employeeId, pin } })).cookie;
  const past = () => new Date(Date.now() - 60000).toISOString();
  try {
    const admin = await signIn('LEND-ADMIN', 'lend-admin-passphrase');
    await request('/api/admin/employees', { method: 'POST', cookie: admin, body: { employees: ['A', 'B', 'C'].map(letter => ({ employeeId: 'EMP-' + letter, name: 'Reader ' + letter, pin: 'reader-passphrase-' + letter })) } });
    const [a, b, c] = await Promise.all(['A', 'B', 'C'].map(letter => signIn('EMP-' + letter, 'reader-passphrase-' + letter)));
    const book = (await request('/api/admin/books?filename=Licensed%20Handbook.pdf', { method: 'POST', cookie: admin, raw: true, body: samplePdf() })).data.book;
    const loans = async cookie => (await request('/api/loans', { cookie })).data.loans;
    const loanFor = async (cookie, bookId) => (await loans(cookie)).find(loan => loan.bookId === bookId);
    const lendingOf = async (cookie, bookId) => (await request('/api/catalog', { cookie })).data.books.find(entry => entry.id === bookId).lending;

    await t.test('a book is free to read until an administrator lends it; built-in books cannot be lent', async () => {
      assert.equal((await request(`/api/books/${book.id}/file`, { cookie: a })).status, 200);
      assert.equal((await lendingOf(a, book.id)), undefined);
      assert.equal((await request('/api/admin/lending/my-life-and-work', { method: 'PUT', cookie: admin, body: { copies: 1, loanDays: 14 } })).status, 400, 'public-domain built-in books are free to read');
      assert.equal((await request(`/api/admin/lending/${book.id}`, { method: 'PUT', cookie: a, body: { copies: 1, loanDays: 14 } })).status, 403);
      const set = await request(`/api/admin/lending/${book.id}`, { method: 'PUT', cookie: admin, body: { copies: 1, loanDays: 14, licence: 'One-user licence from the publisher' } });
      assert.equal(set.status, 200);
      assert.deepEqual(await lendingOf(a, book.id), { kind: 'digital', copies: 1, available: 1, waiting: 0, loanDays: 14 });
      assert.equal((await request(`/api/books/${book.id}/file`, { cookie: a })).status, 403);
      assert.equal((await request(`/api/books/${book.id}/file`, { cookie: admin })).status, 200, 'administrators can still check the file');
    });

    await t.test('borrowing takes the copy; the next readers wait in order', async () => {
      assert.equal((await request('/api/loans', { method: 'POST', cookie: a, body: { bookId: book.id } })).status, 200);
      const loanA = await loanFor(a, book.id);
      assert.equal(loanA.status, 'active');
      assert.ok(Date.parse(loanA.dueAt) > Date.now() + 13 * 86400000);
      assert.equal((await request(`/api/books/${book.id}/file`, { cookie: a })).status, 200);
      assert.equal((await request(`/api/books/${book.id}/file`, { cookie: b })).status, 403);
      assert.equal((await request('/api/loans', { method: 'POST', cookie: a, body: { bookId: book.id } })).status, 409, 'one loan per book');
      await request('/api/loans', { method: 'POST', cookie: b, body: { bookId: book.id } });
      await request('/api/loans', { method: 'POST', cookie: c, body: { bookId: book.id } });
      assert.deepEqual([(await loanFor(b, book.id)).status, (await loanFor(b, book.id)).position], ['waiting', 1]);
      assert.equal((await loanFor(c, book.id)).position, 2);
      assert.deepEqual(await lendingOf(c, book.id), { kind: 'digital', copies: 1, available: 0, waiting: 2, loanDays: 14 });
      // Someone is waiting, so the loan cannot be renewed.
      assert.equal((await loanFor(a, book.id)).canRenew, false);
      assert.equal((await request(`/api/loans/${loanA.id}/renew`, { method: 'POST', cookie: a })).status, 409);
    });

    await t.test('returning hands the copy to the next reader, who is told', async () => {
      const loanA = await loanFor(a, book.id);
      assert.equal((await request(`/api/loans/${loanA.id}/return`, { method: 'POST', cookie: b })).status, 404, 'only the borrower can return a loan');
      assert.equal((await request(`/api/loans/${loanA.id}/return`, { method: 'POST', cookie: a })).status, 200);
      const loanB = await loanFor(b, book.id);
      assert.equal(loanB.status, 'active');
      assert.equal(loanB.notified, false);
      assert.equal((await request(`/api/books/${book.id}/file`, { cookie: b })).status, 200);
      await request(`/api/loans/${loanB.id}/seen`, { method: 'POST', cookie: b });
      assert.equal((await loanFor(b, book.id)).notified, true);
      assert.equal((await loanFor(c, book.id)).position, 1);
    });

    await t.test('a digital loan returns itself on its due date', async () => {
      const loanB = await loanFor(b, book.id);
      await app.db.query('UPDATE library_loans SET due_at=$1 WHERE id=$2', [past(), loanB.id]);
      assert.equal(await loanFor(b, book.id), undefined);
      assert.equal((await request(`/api/books/${book.id}/file`, { cookie: b })).status, 403);
      assert.equal((await loanFor(c, book.id)).status, 'active');
    });

    await t.test('renewal works when nobody is waiting, at most twice', async () => {
      const loanC = await loanFor(c, book.id);
      assert.equal(loanC.canRenew, true);
      for (let i = 0; i < 2; i++) assert.equal((await request(`/api/loans/${loanC.id}/renew`, { method: 'POST', cookie: c })).status, 200);
      assert.equal((await request(`/api/loans/${loanC.id}/renew`, { method: 'POST', cookie: c })).status, 409);
      assert.equal((await loanFor(c, book.id)).renewals, 2);
    });

    const print = (await request('/api/admin/lending/print', { method: 'POST', cookie: admin, body: { title: 'The Toyota Production System', author: 'Taiichi Ohno', category: 'Manufacturing & management', copies: 1, loanDays: 21, location: 'Plant library, shelf B3', licence: 'Two printed copies bought in 2026' } })).data.id;

    await t.test('printed books: request, collect at the desk, return, and the next request is set aside', async () => {
      assert.ok(print);
      const entry = (await request('/api/catalog', { cookie: a })).data.books.find(item => item.id === print);
      assert.equal(entry.format, 'print');
      assert.deepEqual(entry.lending, { kind: 'print', copies: 1, available: 1, waiting: 0, loanDays: 21, location: 'Plant library, shelf B3' });
      assert.equal((await request(`/api/books/${print}/file`, { cookie: a })).status, 404, 'printed books have no file');
      await request('/api/loans', { method: 'POST', cookie: a, body: { bookId: print } });
      await request('/api/loans', { method: 'POST', cookie: b, body: { bookId: print } });
      const ready = await loanFor(a, print);
      assert.equal(ready.status, 'ready');
      assert.equal((await request(`/api/loans/${ready.id}/return`, { method: 'POST', cookie: a })).status, 409);
      assert.equal((await request(`/api/admin/loans/${ready.id}/checkout`, { method: 'POST', cookie: a })).status, 403);
      const desk = await request(`/api/admin/loans/${ready.id}/checkout`, { method: 'POST', cookie: admin });
      assert.equal(desk.status, 200);
      const active = desk.data.loans.find(loan => loan.id === ready.id);
      assert.equal(active.status, 'active');
      assert.equal(active.employee, 'Reader A (EMP-A)');
      // Printed loans are not returned automatically: an overdue copy shows on the desk list.
      await app.db.query('UPDATE library_loans SET due_at=$1 WHERE id=$2', [past(), ready.id]);
      const overview = (await request('/api/admin/lending', { cookie: admin })).data;
      assert.equal(overview.loans.find(loan => loan.id === ready.id).overdue, true);
      assert.equal(overview.titles.find(title => title.bookId === print).overdue, 1);
      await request(`/api/admin/loans/${ready.id}/checkin`, { method: 'POST', cookie: admin });
      assert.equal((await loanFor(b, print)).status, 'ready');
      assert.equal((await loanFor(b, print)).notified, false);
    });

    await t.test('an uncollected copy lapses, and the desk can lend a free copy directly', async () => {
      const ready = await loanFor(b, print);
      await app.db.query('UPDATE library_loans SET due_at=$1 WHERE id=$2', [past(), ready.id]);
      assert.equal(await loanFor(b, print), undefined);
      assert.equal((await request('/api/admin/lending/desk', { method: 'POST', cookie: admin, body: { bookId: print, employeeId: 'emp-c' } })).status, 200);
      assert.equal((await loanFor(c, print)).status, 'active');
      assert.equal((await request('/api/admin/lending/desk', { method: 'POST', cookie: admin, body: { bookId: print, employeeId: 'EMP-B' } })).status, 409, 'no copy is free');
      assert.equal(await loanFor(b, print), undefined, 'a failed desk loan leaves no waiting place behind');
      assert.equal((await request('/api/admin/lending/desk', { method: 'POST', cookie: admin, body: { bookId: print, employeeId: 'NOBODY' } })).status, 404);
    });

    await t.test('waiting places can be cancelled, and per-person limits apply', async () => {
      const extra = [];
      for (let i = 0; i < 6; i++) {
        const uploaded = (await request(`/api/admin/books?filename=Licensed%20${i}.pdf`, { method: 'POST', cookie: admin, raw: true, body: Buffer.concat([samplePdf(), Buffer.from(`\n%${i}\n`)]) })).data.book;
        await request(`/api/admin/lending/${uploaded.id}`, { method: 'PUT', cookie: admin, body: { copies: 1, loanDays: 7 } });
        extra.push(uploaded.id);
      }
      // Five loans is the limit; the sixth is refused.
      for (const id of extra.slice(0, 5)) assert.equal((await request('/api/loans', { method: 'POST', cookie: a, body: { bookId: id } })).status, 200);
      const over = await request('/api/loans', { method: 'POST', cookie: a, body: { bookId: extra[5] } });
      assert.equal(over.status, 409);
      assert.match(over.data.error, /5 books on loan/);
      await request('/api/loans', { method: 'POST', cookie: b, body: { bookId: extra[0] } });
      const waiting = await loanFor(b, extra[0]);
      assert.equal((await request(`/api/loans/${waiting.id}/cancel`, { method: 'POST', cookie: b })).status, 200);
      assert.equal(await loanFor(b, extra[0]), undefined);
    });

    await t.test('stopping lending makes the book free to read again and closes its loans', async () => {
      assert.equal((await request(`/api/admin/lending/${print}`, { method: 'DELETE', cookie: admin })).status, 400, 'printed books are always lent');
      assert.equal((await request(`/api/admin/lending/${book.id}`, { method: 'DELETE', cookie: admin })).status, 200);
      assert.equal(await lendingOf(a, book.id), undefined);
      assert.equal(await loanFor(c, book.id), undefined);
      assert.equal((await request(`/api/books/${book.id}/file`, { cookie: b })).status, 200);
    });

    await t.test('lending changes appear in the activity log', async () => {
      const actions = (await request('/api/admin/activity?limit=100', { cookie: admin })).data.entries.map(entry => entry.action);
      for (const action of ['lending.policy', 'lending.print', 'loan.checkout', 'loan.checkin', 'lending.stop']) assert.ok(actions.includes(action), action);
    });
  } finally {
    await app.close();
    rmSync(directory, { recursive: true, force: true });
  }
});
