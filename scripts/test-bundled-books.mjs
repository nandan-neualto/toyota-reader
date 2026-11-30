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
  await t.test('every listed book has a cover and either a shipped file or a Gutenberg source', () => {
    assert.ok(bundled.length >= 150);
    assert.equal(new Set(bundled.map(book => book.id)).size, bundled.length);
    assert.equal(new Set(bundled.map(book => book.digest)).size, bundled.length);
    for (const book of bundled) {
      assert.match(book.id, /^[a-z0-9-]+$/);
      assert.ok(['epub', 'pdf'].includes(book.format), `${book.id} format`);
      assert.equal(book.url, `/books/library/${book.id}.${book.format}`);
      for (const field of ['title', 'author', 'category', 'description', 'language']) assert.ok(book[field], `${book.id} has a ${field}`);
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
      assert.ok(['images-3', 'text'].includes(book.edition), `${book.id} edition`);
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
      assert.deepEqual((await (await fetch(base + '/api/health')).json()).catalogue, { copied: 0, total: 4 });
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
      assert.deepEqual((await (await fetch(base + '/api/health')).json()).catalogue, { copied: 2, total: 4 });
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
    const list = [1, 2, 3].map(n => ({ id: `warm-${n}`, title: `Warm ${n}`, author: 'Test', format: 'epub', language: 'en', category: 'Tests', description: 'Test book', url: `/books/library/warm-${n}.epub`, cover: '/books/library/none.jpg', digest: `gutenberg-${n}`, addedAt: '2000-01-01T00:00:00.000Z', gutenberg: n, edition: 'text' }));
    const directory = mkdtempSync(join(tmpdir(), 'toyota-prefetch-test-'));
    const app = await createLibraryServer({ sqlitePath: join(directory, 'library.sqlite'), adminId: 'WARM-ADMIN', adminPin: 'warm-admin-passphrase', production: false, ebookConvert: false, bundledBooks: list, remoteSources: ['http://127.0.0.1:' + mirror.address().port], prefetchBooks: true, prefetchStart: 10, prefetchDelay: 10 });
    try {
      const deadline = Date.now() + 5000;
      let copied = 0;
      while (Date.now() < deadline && copied < 3) { await new Promise(resolve => setTimeout(resolve, 50)); [{ copied }] = await app.db.query('SELECT COUNT(*) AS copied FROM library_books WHERE byte_size>0'); copied = Number(copied); }
      assert.equal(copied, 3);
    } finally {
      await app.close();
      await new Promise(resolve => mirror.close(resolve));
      rmSync(directory, { recursive: true, force: true });
    }
  });
});
