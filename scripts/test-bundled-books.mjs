import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { createServer } from 'node:http';
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createLibraryServer } from '../server/library-server.mjs';
import { sampleEpub } from './library-fixtures.mjs';

const bundled = JSON.parse(readFileSync(new URL('../lib/bundled-books.json', import.meta.url), 'utf8'));
const publicFile = url => new URL('../public' + url, import.meta.url);
const shipped = bundled.filter(book => !book.gutenberg), remote = bundled.filter(book => book.gutenberg);

test('bundled public-domain books', async t => {
  await t.test('every listed book has either a shipped file or a Gutenberg source; curated ones have covers', () => {
    assert.ok(bundled.length >= 2000);
    assert.ok(bundled.filter(book => !book.onDemand).length >= 150);
    assert.equal(new Set(bundled.map(book => book.id)).size, bundled.length);
    assert.equal(new Set(bundled.map(book => book.digest)).size, bundled.length);
    assert.equal(new Set(bundled.filter(book => book.gutenberg).map(book => book.gutenberg)).size, bundled.filter(book => book.gutenberg).length, 'each Gutenberg book is listed once');
    for (const book of bundled) {
      assert.match(book.id, /^[a-z0-9-]+$/);
      assert.ok(['epub', 'pdf'].includes(book.format), `${book.id} format`);
      assert.ok(['en', 'ja'].includes(book.language), `${book.id} language`);
      assert.equal(book.url, `/books/library/${book.id}.${book.format}`);
      for (const field of ['title', 'author', 'category', 'language']) assert.ok(book[field], `${book.id} has a ${field}`);
      if (book.onDemand) { assert.equal(book.cover, undefined, `${book.id} uses a drawn cover`); continue; }
      assert.ok(book.description, `${book.id} has a description`);
      const cover = readFileSync(publicFile(book.cover));
      assert.deepEqual([...cover.subarray(0, 3)], [0xff, 0xd8, 0xff], `${book.id} cover is a JPEG`);
    }
    for (const book of shipped) {
      const bytes = readFileSync(publicFile(book.url));
      // EPUB readers need an uncompressed "mimetype" entry first.
      if (book.format === 'epub') assert.equal(bytes.subarray(0, 58).toString('latin1').slice(30), 'mimetypeapplication/epub+zip', `${book.id} is an EPUB`);
      else assert.equal(bytes.subarray(0, 5).toString(), '%PDF-', `${book.id} is a PDF`);
      assert.equal(createHash('sha256').update(bytes).digest('hex'), book.digest, `${book.id} digest`);
    }
    for (const book of remote) {
      assert.ok(Number.isInteger(book.gutenberg) && book.gutenberg > 0, `${book.id} Gutenberg number`);
      assert.ok(['images-3', 'text', 'auto'].includes(book.edition), `${book.id} edition`);
      assert.equal(book.format, 'epub');
      assert.equal(existsSync(publicFile(book.url)), false, `${book.id} is copied on first use, not shipped`);
    }
  });

  await t.test('the server adds shipped books once, serves them and keeps an administrator’s changes', async () => {
    const directory = mkdtempSync(join(tmpdir(), 'toyota-bundled-test-'));
    const config = { sqlitePath: join(directory, 'library.sqlite'), adminId: 'SHELF-ADMIN', adminPin: 'shelf-admin-passphrase', production: false, ebookConvert: false, bundledBooks: shipped };
    let app = await createLibraryServer(config);
    const listen = async () => { await new Promise(resolve => app.server.listen(0, '127.0.0.1', resolve)); return 'http://127.0.0.1:' + app.server.address().port; };
    try {
      let base = await listen();
      const signIn = async () => (await fetch(base + '/api/session', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ employeeId: 'SHELF-ADMIN', pin: 'shelf-admin-passphrase' }) })).headers.get('set-cookie').split(';')[0];
      let cookie = await signIn();
      const catalog = async () => (await (await fetch(base + '/api/catalog', { headers: { cookie } })).json()).books;
      const books = await catalog();
      for (const book of shipped) {
        const entry = books.find(item => item.id === book.id);
        assert.ok(entry, `${book.id} is in the catalogue`);
        assert.equal(entry.cover, book.cover);
        const response = await fetch(base + `/api/books/${book.id}/file`, { headers: { cookie } });
        assert.equal(response.status, 200, book.id);
        assert.equal(response.headers.get('content-type'), book.format === 'pdf' ? 'application/pdf' : 'application/epub+zip');
        await response.arrayBuffer();
      }
      const first = shipped.find(book => book.format === 'epub');
      // Uploading the identical file is recognised as a book the library already has.
      const duplicate = await fetch(base + `/api/admin/books?filename=${first.id}.epub`, { method: 'POST', headers: { cookie }, body: readFileSync(publicFile(first.url)) });
      assert.equal(duplicate.status, 200);
      assert.equal((await duplicate.json()).book.id, first.id);
      const archived = { ...books.find(item => item.id === first.id), title: 'Renamed by the administrator', active: false };
      assert.equal((await fetch(base + `/api/admin/books/${first.id}`, { method: 'PUT', headers: { cookie, 'content-type': 'application/json' }, body: JSON.stringify(archived) })).status, 200);
      // A book later taken off the built-in list is archived on the next start.
      const withdrawn = shipped.find(book => book.id !== first.id);
      await app.close();
      app = await createLibraryServer({ ...config, bundledBooks: shipped.filter(book => book.id !== withdrawn.id) });
      base = await listen();
      cookie = await signIn();
      const after = await catalog();
      assert.equal(after.some(item => item.id === first.id), false, 'an archived book stays archived after a restart');
      assert.equal(after.some(item => item.id === withdrawn.id), false, 'a withdrawn book is archived');
      assert.equal(after.filter(item => shipped.some(book => book.id === item.id)).length, shipped.length - 2);
    } finally {
      await app.close();
      rmSync(directory, { recursive: true, force: true });
    }
  });

  await t.test('catalogue books are copied from a Gutenberg mirror on first use and then served from storage', async () => {
    const epub = sampleEpub(), requests = [];
    let mode = 'ok';
    const mirror = createServer((req, res) => {
      requests.push(req.url);
      if (mode === 'down' || req.url.startsWith('/down/')) { res.writeHead(503); return res.end(); }
      if (req.url === '/up/1001/pg1001-images-3.epub') { res.writeHead(200, { 'content-type': 'application/epub+zip' }); return setTimeout(() => res.end(epub), 80); }
      if (req.url === '/up/1002/pg1002.epub') { res.writeHead(200); return res.end(epub); }
      if (req.url === '/up/1003/pg1003-images-3.epub') { res.writeHead(200); return res.end('<html>not a book</html>'); }
      res.writeHead(404); res.end();
    });
    await new Promise(resolve => mirror.listen(0, '127.0.0.1', resolve));
    const host = 'http://127.0.0.1:' + mirror.address().port;
    const entry = (id, gutenberg, edition = 'images-3') => ({ id, title: id, author: 'Test', format: 'epub', language: 'en', category: 'Tests', description: 'Test book', url: `/books/library/${id}.epub`, cover: '/books/library/none.jpg', digest: 'gutenberg-' + gutenberg, addedAt: '2000-01-01T00:00:00.000Z', gutenberg, edition });
    const list = [entry('remote-one', 1001), entry('remote-text', 1002, 'text'), entry('remote-broken', 1003), entry('remote-missing', 1004)];
    const directory = mkdtempSync(join(tmpdir(), 'toyota-remote-test-'));
    const app = await createLibraryServer({ sqlitePath: join(directory, 'library.sqlite'), adminId: 'REMOTE-ADMIN', adminPin: 'remote-admin-passphrase', production: false, ebookConvert: false, bundledBooks: list, remoteSources: [host + '/down', host + '/up'], remoteTimeout: 5000 });
    await new Promise(resolve => app.server.listen(0, '127.0.0.1', resolve));
    const base = 'http://127.0.0.1:' + app.server.address().port;
    try {
      assert.deepEqual((await (await fetch(base + '/api/health')).json()).catalogue, { copied: 0, total: 4, curated: 4, storedMb: 0 });
      // Guests open built-in books by their public address, without signing in. Two readers at once share one download.
      const [a, b] = await Promise.all([fetch(base + '/books/library/remote-one.epub'), fetch(base + '/books/library/remote-one.epub')]);
      assert.equal(a.status, 200); assert.equal(b.status, 200);
      assert.equal(a.headers.get('content-type'), 'application/epub+zip');
      assert.deepEqual(Buffer.from(await a.arrayBuffer()), epub); await b.arrayBuffer();
      assert.equal(requests.filter(url => url.endsWith('/1001/pg1001-images-3.epub')).length, 2, 'one try per mirror: the failing one, then the working one');
      // Once copied, the mirror is not asked again.
      mode = 'down';
      const again = await fetch(base + '/books/library/remote-one.epub', { headers: { range: 'bytes=0-9' } });
      assert.equal(again.status, 206);
      assert.equal((await again.arrayBuffer()).byteLength, 10);
      mode = 'ok';
      // The text-only edition uses Gutenberg's plain file name.
      assert.equal((await fetch(base + '/books/library/remote-text.epub')).status, 200);
      // A mirror answer that is not an EPUB is refused, and a book no mirror has gives a clear message.
      const broken = await fetch(base + '/books/library/remote-broken.epub');
      assert.equal(broken.status, 503);
      assert.match((await broken.json()).error, /Project Gutenberg/);
      assert.equal((await fetch(base + '/books/library/remote-missing.epub')).status, 503);
      assert.equal((await fetch(base + '/books/library/not-listed.epub')).status, 404);
      const health = (await (await fetch(base + '/api/health')).json()).catalogue;
      assert.equal(health.copied, 2); assert.equal(health.total, 4);
      // Signed-in readers get the same copy through the book file address; archived books are unavailable.
      const cookie = (await fetch(base + '/api/session', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ employeeId: 'REMOTE-ADMIN', pin: 'remote-admin-passphrase' }) })).headers.get('set-cookie').split(';')[0];
      assert.equal((await fetch(base + '/api/books/remote-text/file', { headers: { cookie } })).status, 200);
      const book = (await (await fetch(base + '/api/catalog', { headers: { cookie } })).json()).books.find(item => item.id === 'remote-one');
      assert.ok(book.bytes > 0, 'the stored copy counts towards library storage');
      await fetch(base + '/api/admin/books/remote-one', { method: 'PUT', headers: { cookie, 'content-type': 'application/json' }, body: JSON.stringify({ ...book, active: false }) });
      assert.equal((await fetch(base + '/books/library/remote-one.epub')).status, 404);
    } finally {
      await app.close();
      await new Promise(resolve => mirror.close(resolve));
      rmSync(directory, { recursive: true, force: true });
    }
  });

  await t.test('production copies the catalogue in the background, one book at a time', async () => {
    const epub = sampleEpub();
    const mirror = createServer((req, res) => { res.writeHead(200); res.end(epub); });
    await new Promise(resolve => mirror.listen(0, '127.0.0.1', resolve));
    // Curated books are copied ahead; the wider catalogue waits until someone opens a book.
    const list = [1, 2, 3, 4, 5].map(n => ({ id: `warm-${n}`, title: `Warm ${n}`, author: 'Test', format: 'epub', language: 'en', category: 'Tests', description: 'Test book', url: `/books/library/warm-${n}.epub`, digest: `gutenberg-${n}`, addedAt: '2000-01-01T00:00:00.000Z', gutenberg: n, edition: 'text', ...(n > 3 ? { onDemand: true } : {}) }));
    const directory = mkdtempSync(join(tmpdir(), 'toyota-prefetch-test-'));
    const app = await createLibraryServer({ sqlitePath: join(directory, 'library.sqlite'), adminId: 'WARM-ADMIN', adminPin: 'warm-admin-passphrase', production: false, ebookConvert: false, bundledBooks: list, remoteSources: ['http://127.0.0.1:' + mirror.address().port], prefetchBooks: true, prefetchStart: 10, prefetchDelay: 10 });
    try {
      const deadline = Date.now() + 5000;
      let copied = 0;
      while (Date.now() < deadline && copied < 3) { await new Promise(resolve => setTimeout(resolve, 50)); [{ copied }] = await app.db.query('SELECT COUNT(*) AS copied FROM library_books WHERE byte_size>0'); copied = Number(copied); }
      await new Promise(resolve => setTimeout(resolve, 200));
      const rows = await app.db.query('SELECT id FROM library_books WHERE byte_size>0 ORDER BY id');
      assert.deepEqual(rows.map(row => row.id), ['warm-1', 'warm-2', 'warm-3']);
    } finally {
      await app.close();
      await new Promise(resolve => mirror.close(resolve));
      rmSync(directory, { recursive: true, force: true });
    }
  });

  await t.test('The Toyota Way is licensed: employees only, streamed page by page, and moved from the old public file', async () => {
    assert.equal(existsSync(new URL('../public/books/toyota-way-continuous-improvement.pdf', import.meta.url)), false, 'not a public file');
    const pdf = readFileSync(new URL('../server/private-books/toyota-way-continuous-improvement.pdf', import.meta.url));
    const directory = mkdtempSync(join(tmpdir(), 'toyota-private-test-'));
    const config = { sqlitePath: join(directory, 'library.sqlite'), adminId: 'PRIVATE-ADMIN', adminPin: 'private-admin-passphrase', production: false, ebookConvert: false, bundledBooks: [] };
    let app = await createLibraryServer(config);
    // A library created before the change still points at the old public file.
    await app.db.query("UPDATE library_books SET source_url='/books/toyota-way-continuous-improvement.pdf' WHERE id='toyota-way-continuous-improvement'");
    await app.close();
    app = await createLibraryServer(config);
    await new Promise(resolve => app.server.listen(0, '127.0.0.1', resolve));
    const base = 'http://127.0.0.1:' + app.server.address().port, address = base + '/api/books/toyota-way-continuous-improvement/file';
    try {
      assert.equal((await app.db.query("SELECT source_url FROM library_books WHERE id='toyota-way-continuous-improvement'"))[0].source_url, 'private:toyota-way-continuous-improvement.pdf');
      assert.equal((await fetch(address)).status, 401, 'guests and the public cannot download it');
      const cookie = (await fetch(base + '/api/session', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ employeeId: 'PRIVATE-ADMIN', pin: 'private-admin-passphrase' }) })).headers.get('set-cookie').split(';')[0];
      const part = await fetch(address, { headers: { cookie, range: 'bytes=0-99' } });
      assert.equal(part.status, 206);
      assert.deepEqual(Buffer.from(await part.arrayBuffer()), pdf.subarray(0, 100));
      const catalog = (await (await fetch(base + '/api/catalog', { headers: { cookie } })).json()).books;
      assert.equal(catalog.find(book => book.id === 'toyota-way-continuous-improvement').builtIn, undefined, 'it can be lent like any licensed book');
      assert.equal((await (await fetch(base + '/api/library/built-in')).json()).books.length, 0);
    } finally {
      await app.close();
      rmSync(directory, { recursive: true, force: true });
    }
  });

  await t.test('LIBRARY_PREFETCH_BOOKS=all copies the whole catalogue in the background', async () => {
    const epub = sampleEpub();
    const mirror = createServer((req, res) => { res.writeHead(200); res.end(epub); });
    await new Promise(resolve => mirror.listen(0, '127.0.0.1', resolve));
    const list = [1, 2, 3, 4].map(n => ({ id: `all-${n}`, title: `All ${n}`, author: 'Test', format: 'epub', language: 'en', category: 'Tests', description: '', url: `/books/library/all-${n}.epub`, digest: `gutenberg-${700 + n}`, addedAt: '1999-01-01T00:00:00.000Z', gutenberg: 700 + n, edition: 'text', ...(n > 1 ? { onDemand: true } : {}) }));
    const directory = mkdtempSync(join(tmpdir(), 'toyota-prefetch-all-'));
    const app = await createLibraryServer({ sqlitePath: join(directory, 'library.sqlite'), adminId: 'ALL-ADMIN', adminPin: 'all-admin-passphrase', production: false, ebookConvert: false, bundledBooks: list, remoteSources: ['http://127.0.0.1:' + mirror.address().port], prefetchBooks: true, prefetchMode: 'all', prefetchStart: 10, prefetchDelay: 10 });
    try {
      const deadline = Date.now() + 5000;
      let copied = 0;
      while (Date.now() < deadline && copied < 4) { await new Promise(resolve => setTimeout(resolve, 50)); copied = Number((await app.db.query('SELECT COUNT(*) AS n FROM library_books WHERE byte_size>0'))[0].n); }
      assert.equal(copied, 4);
    } finally {
      await app.close();
      await new Promise(resolve => mirror.close(resolve));
      rmSync(directory, { recursive: true, force: true });
    }
  });

  await t.test('a large catalogue: batched seeding, a public list for guests, automatic editions and a storage cap', async () => {
    const epub = sampleEpub(), big = Buffer.alloc(3 * 1024 * 1024 + 10, 1), requests = [];
    const mirror = createServer((req, res) => {
      requests.push(req.url);
      if (req.url.endsWith('-images-3.epub')) { res.writeHead(200, { 'content-length': big.length }); return res.end(big); }
      res.writeHead(200); res.end(epub);
    });
    await new Promise(resolve => mirror.listen(0, '127.0.0.1', resolve));
    const list = Array.from({ length: 250 }, (_, index) => ({ id: `many-${index}`, title: `Book ${index}`, author: 'Test', format: 'epub', language: 'en', category: index % 2 ? 'Classic novels' : 'Philosophy', description: '', url: `/books/library/many-${index}.epub`, digest: `gutenberg-${5000 + index}`, addedAt: '2000-01-01T00:00:00.000Z', gutenberg: 5000 + index, edition: 'auto', onDemand: true }));
    const directory = mkdtempSync(join(tmpdir(), 'toyota-many-test-'));
    // Room for one copy (the sample EPUB is about 2 KB); the next book is passed through without being kept.
    const app = await createLibraryServer({ sqlitePath: join(directory, 'library.sqlite'), adminId: 'MANY-ADMIN', adminPin: 'many-admin-passphrase', production: false, ebookConvert: false, bundledBooks: list, remoteSources: ['http://127.0.0.1:' + mirror.address().port], catalogueCacheMb: (epub.length * 1.5) / 1024 / 1024 });
    await new Promise(resolve => app.server.listen(0, '127.0.0.1', resolve));
    const base = 'http://127.0.0.1:' + app.server.address().port;
    try {
      const [{ total }] = await app.db.query("SELECT COUNT(*) AS total FROM library_books WHERE digest LIKE 'gutenberg-%'");
      assert.equal(Number(total), 250);
      // Guests get the built-in list, with public book addresses, without signing in.
      const guest = await fetch(base + '/api/library/built-in');
      assert.equal(guest.status, 200);
      const books = (await guest.json()).books;
      assert.equal(books.length, 250, 'only the public-domain books');
      assert.equal(books.some(book => book.id === 'toyota-way-continuous-improvement'), false, 'The Toyota Way is for employees only');
      assert.equal(books.find(book => book.id === 'many-7').url, '/books/library/many-7.epub');
      // The illustrated edition is over 3 MB, so the text-only edition is used.
      const first = await fetch(base + '/books/library/many-1.epub');
      assert.equal(first.status, 200);
      assert.deepEqual(Buffer.from(await first.arrayBuffer()), epub);
      assert.deepEqual(requests.filter(url => url.includes('/5001/')), ['/5001/pg5001-images-3.epub', '/5001/pg5001.epub']);
      // The second copy would pass the storage cap: it is served but not kept.
      const second = await fetch(base + '/books/library/many-2.epub');
      assert.equal(second.status, 200);
      assert.deepEqual(Buffer.from(await second.arrayBuffer()), epub);
      const stored = await app.db.query('SELECT id FROM library_books WHERE byte_size>0');
      assert.deepEqual(stored.map(row => row.id), ['many-1']);
      assert.equal((await (await fetch(base + '/api/health')).json()).catalogue.copied, 1);
    } finally {
      await app.close();
      await new Promise(resolve => mirror.close(resolve));
      rmSync(directory, { recursive: true, force: true });
    }
  });
});
