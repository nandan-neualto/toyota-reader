import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createLibraryServer } from '../server/library-server.mjs';
import { catalogCsv } from '../lib/catalog-controls.mjs';
import { samplePdf } from './library-fixtures.mjs';

test('uploads record why Toyota may share a book; only administrators see it', async () => {
  const directory = mkdtempSync(join(tmpdir(), 'toyota-licence-test-'));
  const app = await createLibraryServer({ sqlitePath: join(directory, 'library.sqlite'), adminId: 'LIC-ADMIN', adminPin: 'licence-admin-passphrase', production: false, ebookConvert: false, bundledBooks: [] });
  await new Promise(resolve => app.server.listen(0, '127.0.0.1', resolve));
  const base = 'http://127.0.0.1:' + app.server.address().port;
  const call = async (path, { cookie, body, raw, method } = {}) => {
    const response = await fetch(base + path, { method: method || (body ? 'POST' : 'GET'), headers: { ...(cookie ? { cookie } : {}), ...(body && !raw ? { 'content-type': 'application/json' } : {}) }, body: body ? (raw ? body : JSON.stringify(body)) : undefined });
    return { status: response.status, cookie: response.headers.get('set-cookie')?.split(';')[0], data: await response.json().catch(() => null) };
  };
  const signIn = async (employeeId, pin) => (await call('/api/session', { body: { employeeId, pin } })).cookie;
  try {
    const admin = await signIn('LIC-ADMIN', 'licence-admin-passphrase');
    await call('/api/admin/employees', { cookie: admin, body: { employees: [{ employeeId: 'READER-L', name: 'Lata Reader', pin: 'licence-reader-pin' }] } });
    const reader = await signIn('READER-L', 'licence-reader-pin');
    const note = '50-user licence from the publisher, invoice 1234';
    const uploaded = await call(`/api/admin/books?filename=Licensed%20Manual.pdf&licence=${encodeURIComponent(note)}&confirm=1`, { cookie: admin, body: samplePdf(), raw: true });
    assert.equal(uploaded.status, 201);
    const id = uploaded.data.book.id;
    const adminBooks = async () => (await call('/api/admin/books', { cookie: admin })).data.books;
    assert.equal((await adminBooks()).find(book => book.id === id).licence, note);
    const catalog = (await call('/api/catalog', { cookie: reader })).data.books;
    assert.equal('licence' in catalog.find(book => book.id === id), false, 'employees do not see licence notes');

    // An edit that does not send the note keeps it; an edit that does changes it.
    const book = catalog.find(item => item.id === id);
    await call('/api/admin/books/' + id, { method: 'PUT', cookie: admin, body: { ...book, title: 'Licensed Manual, 2nd edition' } });
    assert.equal((await adminBooks()).find(item => item.id === id).licence, note);
    await call('/api/admin/books/' + id, { method: 'PUT', cookie: admin, body: { ...book, licence: 'Licence renewed to 2028' } });
    const current = (await adminBooks()).find(item => item.id === id);
    assert.equal(current.licence, 'Licence renewed to 2028');
    assert.equal((await call('/api/admin/books/' + id, { method: 'PUT', cookie: admin, body: { ...book, licence: 'x'.repeat(501) } })).status, 400);

    const log = (await call('/api/admin/activity?limit=20', { cookie: admin })).data.entries;
    assert.match(log.find(entry => entry.action === 'book.add').detail, /right to share confirmed · 50-user licence/);
    assert.match(log.find(entry => entry.action === 'book.edit' && entry.detail.includes('licence')).detail, /Changed .*licence/);

    const csv = catalogCsv([current]);
    assert.ok(csv.split('\r\n')[0].endsWith('"Licence or source"'));
    assert.ok(csv.includes('Licence renewed to 2028'));
  } finally {
    await app.close();
    rmSync(directory, { recursive: true, force: true });
  }
});
