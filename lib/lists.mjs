// Book lists. Employees keep their own lists, like Calibre-Web shelves, and may share one with colleagues by link.
// Administrators publish learning paths, like Kavita reading lists: an ordered set of books to read one after another.

export const LIST_LIMITS = { lists: 20, books: 200, paths: 50, pathBooks: 30, title: 80, description: 500 };
const BOOK_ID = /^[\w-]{1,120}$/;

/** Validates a list or learning path. Throws an Error whose message can be shown as is. */
export function cleanList(input, kind = 'personal') {
  if (!input || typeof input !== 'object' || Array.isArray(input)) throw new Error('Invalid list.');
  const title = typeof input.title === 'string' ? input.title.trim().replace(/\s+/g, ' ') : '';
  if (!title) throw new Error('Give the list a name.');
  if (title.length > LIST_LIMITS.title) throw new Error('Use at most 80 characters for the name.');
  const description = typeof input.description === 'string' ? input.description.trim() : '';
  if (description.length > LIST_LIMITS.description) throw new Error('Use at most 500 characters for the description.');
  const ids = input.bookIds ?? [];
  if (!Array.isArray(ids) || ids.some(id => typeof id !== 'string' || !BOOK_ID.test(id))) throw new Error('Choose books from the catalogue.');
  const bookIds = [...new Set(ids)];
  const most = kind === 'path' ? LIST_LIMITS.pathBooks : LIST_LIMITS.books;
  if (bookIds.length > most) throw new Error(kind === 'path' ? 'A learning path can have at most 30 books.' : 'A list can have at most 200 books.');
  if (kind === 'path') {
    const published = input.published === true, featured = input.featured === true && published;
    return { title, description, bookIds, published, featured };
  }
  return { title, description, bookIds, shared: input.shared === true };
}

/** How far an employee is through a path: finished books, the next one to read, and a percentage. */
export function pathProgress(bookIds, records = {}) {
  const finished = bookIds.filter(id => records[id]?.completed).length;
  const next = bookIds.find(id => !records[id]?.completed) ?? null;
  return { finished, total: bookIds.length, next, percent: bookIds.length ? Math.round(finished / bookIds.length * 100) : 0, done: bookIds.length > 0 && finished === bookIds.length };
}

/** Totals for administrators: how many people started a path and how many finished every book in it. No names. */
export function pathTotals(bookIds, rows) {
  const ids = new Set(bookIds), byUser = new Map();
  for (const { userId, bookId, record } of rows) {
    if (!ids.has(bookId) || !record) continue;
    if (!byUser.has(userId)) byUser.set(userId, { started: false, completed: new Set() });
    const person = byUser.get(userId);
    if (record.started || record.completed) person.started = true;
    if (record.completed) person.completed.add(bookId);
  }
  let started = 0, finished = 0;
  for (const person of byUser.values()) {
    if (person.started) started++;
    if (ids.size && person.completed.size === ids.size) finished++;
  }
  return { started, finished };
}
