// Employees' own book lists, and the learning paths administrators publish.
// A list is private unless its owner shares it; colleagues then see it by link, with the owner's first name and last initial.
// Administrators see how many people started and finished a path, never who.
import { randomUUID } from 'node:crypto';
import { LIST_LIMITS, cleanList, pathTotals } from '../lib/lists.mjs';
import { reviewerName } from '../lib/feedback.mjs';
import { NOTICE_TEXT } from '../lib/notifications.mjs';

const readIds = value => { try { const ids = JSON.parse(value || '[]'); return Array.isArray(ids) ? ids.filter(id => typeof id === 'string') : []; } catch { return []; } };

export function createLists({ db, now, fail, audit, notifications, readingRows }) {
  const valid = (input, kind) => { try { return cleanList(input, kind); } catch (error) { fail(400, error.message); } };
  const out = (row, extra = {}) => ({
    id: row.id, kind: row.kind, title: row.title, description: row.description, bookIds: readIds(row.book_ids),
    ...(row.kind === 'path' ? { published: !!Number(row.published), featured: !!Number(row.featured) } : { shared: !!Number(row.shared) }),
    createdAt: row.created_at, updatedAt: row.updated_at, ...extra,
  });
  /** Books newly added to a list must be in the catalogue; books already on it may since have been archived. */
  async function checkNewBooks(ids, previous = []) {
    const added = ids.filter(id => !previous.includes(id));
    if (!added.length) return;
    const rows = await db.query(`SELECT id FROM library_books WHERE active=1 AND id IN (${added.map((_, index) => '$' + (index + 1)).join(',')})`, added);
    if (rows.length !== added.length) fail(400, 'A chosen book is archived or no longer in the catalogue. Choose another.');
  }
  async function own(user, id) {
    const [row] = await db.query("SELECT * FROM library_lists WHERE id=$1 AND kind='personal'", [id]);
    if (!row || row.owner_id !== user.id) fail(404, 'List not found.');
    return row;
  }

  const mine = async userId => (await db.query("SELECT * FROM library_lists WHERE owner_id=$1 AND kind='personal' ORDER BY updated_at DESC,title", [userId])).map(row => out(row, { mine: true }));
  async function create(user, input) {
    const list = valid(input, 'personal');
    const [{ total }] = await db.query("SELECT COUNT(*) AS total FROM library_lists WHERE owner_id=$1 AND kind='personal'", [user.id]);
    if (Number(total) >= LIST_LIMITS.lists) fail(409, 'You can keep at most 20 lists. Delete one to make another.');
    await checkNewBooks(list.bookIds);
    const id = randomUUID(), at = now();
    await db.query("INSERT INTO library_lists(id,owner_id,kind,title,description,book_ids,shared,published,featured,created_at,updated_at) VALUES($1,$2,'personal',$3,$4,$5,$6,0,0,$7,$7)",
      [id, user.id, list.title, list.description, JSON.stringify(list.bookIds), list.shared ? 1 : 0, at]);
    return id;
  }
  async function update(user, id, input) {
    const row = await own(user, id), list = valid(input, 'personal');
    await checkNewBooks(list.bookIds, readIds(row.book_ids));
    await db.query('UPDATE library_lists SET title=$1,description=$2,book_ids=$3,shared=$4,updated_at=$5 WHERE id=$6', [list.title, list.description, JSON.stringify(list.bookIds), list.shared ? 1 : 0, now(), id]);
  }
  /** Adds a book to a list, or takes it off, without resending the whole list. */
  async function toggleBook(user, id, bookId, add) {
    const row = await own(user, id), ids = readIds(row.book_ids);
    const next = add ? (ids.includes(bookId) ? ids : [...ids, bookId]) : ids.filter(item => item !== bookId);
    if (next.length > LIST_LIMITS.books) fail(409, 'A list can have at most 200 books.');
    if (add) await checkNewBooks(next, ids);
    await db.query('UPDATE library_lists SET book_ids=$1,updated_at=$2 WHERE id=$3', [JSON.stringify(next), now(), id]);
  }
  async function remove(user, id) { await own(user, id); await db.query('DELETE FROM library_lists WHERE id=$1', [id]); }

  /** A list or path opened by link: personal lists only by their owner or, once shared, by colleagues. */
  async function view(user, id) {
    const [row] = await db.query('SELECT l.*,u.name AS owner_name FROM library_lists l JOIN library_users u ON u.id=l.owner_id WHERE l.id=$1', [id]);
    if (!row) fail(404, 'List not found.');
    if (row.kind === 'personal') {
      const mineToo = row.owner_id === user.id;
      if (!mineToo && !Number(row.shared)) fail(404, 'List not found.');
      return out(row, { owner: mineToo ? '' : reviewerName(row.owner_name), mine: mineToo });
    }
    if (!Number(row.published) && user.role !== 'admin') fail(404, 'List not found.');
    return out(row);
  }

  const paths = async () => (await db.query("SELECT * FROM library_lists WHERE kind='path' AND published=1 ORDER BY featured DESC,updated_at DESC,title")).map(row => out(row));
  async function adminPaths() {
    const rows = await db.query("SELECT * FROM library_lists WHERE kind='path' ORDER BY updated_at DESC,title"), reading = await readingRows();
    return rows.map(row => out(row, { totals: pathTotals(readIds(row.book_ids), reading) }));
  }
  async function savePath(admin, input, id = null) {
    const path = valid(input, 'path'), at = now();
    let old = null;
    if (id) { [old] = await db.query("SELECT * FROM library_lists WHERE id=$1 AND kind='path'", [id]); if (!old) fail(404, 'List not found.'); }
    else {
      const [{ total }] = await db.query("SELECT COUNT(*) AS total FROM library_lists WHERE kind='path'");
      if (Number(total) >= LIST_LIMITS.paths) fail(409, 'The library can have at most 50 learning paths.');
    }
    await checkNewBooks(path.bookIds, old ? readIds(old.book_ids) : []);
    const values = [path.title, path.description, JSON.stringify(path.bookIds), path.published ? 1 : 0, path.featured ? 1 : 0, at];
    if (old) await db.query('UPDATE library_lists SET title=$1,description=$2,book_ids=$3,published=$4,featured=$5,updated_at=$6 WHERE id=$7', [...values, id]);
    else { id = randomUUID(); await db.query("INSERT INTO library_lists(id,owner_id,kind,title,description,book_ids,shared,published,featured,created_at,updated_at) VALUES($7,$8,'path',$1,$2,$3,0,$4,$5,$6,$6)", [...values, id, admin.id]); }
    const state = path.featured ? 'featured' : path.published ? 'published' : 'draft';
    await audit(admin, old ? 'path.update' : 'path.create', path.title, `${path.bookIds.length} ${path.bookIds.length === 1 ? 'book' : 'books'} · ${state}`);
    // Employees hear about a path when it is first featured on the home page.
    if (path.featured && !(old && Number(old.featured))) {
      for (const { id: userId } of await db.query('SELECT id FROM library_users WHERE active=1 AND id<>$1', [admin.id]))
        await notifications.notify(userId, 'path', NOTICE_TEXT.path, { title: path.title }, { listId: id });
    }
    return id;
  }
  async function deletePath(admin, id) {
    const [row] = await db.query("SELECT title FROM library_lists WHERE id=$1 AND kind='path'", [id]);
    if (!row) fail(404, 'List not found.');
    await db.query('DELETE FROM library_lists WHERE id=$1', [id]);
    await db.query("DELETE FROM library_notifications WHERE list_id=$1", [id]);
    await audit(admin, 'path.delete', row.title);
  }

  return { mine, create, update, toggleBook, remove, view, paths, adminPaths, savePath, deletePath };
}
