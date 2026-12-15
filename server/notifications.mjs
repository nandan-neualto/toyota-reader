// Each employee's notices, the authors and collections they follow, and books colleagues recommend to them.
import { randomUUID } from 'node:crypto';
import { FOLLOW_LIMIT, NOTICE_DAYS, NOTICE_LIST, NOTICE_TEXT, RECOMMEND_DAILY, cleanFollow, cleanRecommendation, readNoticeVars } from '../lib/notifications.mjs';
import { reviewerName } from '../lib/feedback.mjs';

export function createNotifications({ db, now, fail }) {
  const valid = (clean, input) => { try { return clean(input); } catch (error) { fail(400, error.message); } };
  const cutoff = () => new Date(Date.parse(now()) - NOTICE_DAYS * 86400000).toISOString();

  /** Adds a notice; q is the query function to use, so lending can add one inside its own transaction. */
  async function add(q, userId, kind, title, vars = {}, { bookId = null, listId = null } = {}) {
    await q('INSERT INTO library_notifications(id,user_id,kind,title,body,book_id,list_id,created_at,read_at) VALUES($1,$2,$3,$4,$5,$6,$7,$8,NULL)',
      [randomUUID(), userId, kind, title, JSON.stringify(vars), bookId, listId, now()]);
  }
  const notify = (userId, kind, title, vars, links) => add(db.query, userId, kind, title, vars, links);

  /** The latest notices from the last 90 days, newest first, with how many are unread. */
  async function list(userId) {
    const rows = await db.query('SELECT * FROM library_notifications WHERE user_id=$1 AND created_at>=$2 ORDER BY created_at DESC,id LIMIT $3', [userId, cutoff(), NOTICE_LIST]);
    const notices = rows.map(row => ({ id: row.id, kind: row.kind, title: row.title, vars: readNoticeVars(row.body), ...(row.book_id ? { bookId: row.book_id } : {}), ...(row.list_id ? { listId: row.list_id } : {}), createdAt: row.created_at, read: !!row.read_at }));
    return { notices, unread: notices.filter(notice => !notice.read).length };
  }
  async function markRead(userId, ids) {
    if (ids === 'all') await db.query('UPDATE library_notifications SET read_at=$1 WHERE user_id=$2 AND read_at IS NULL', [now(), userId]);
    else {
      if (!Array.isArray(ids) || ids.length > 100 || ids.some(id => typeof id !== 'string')) fail(400, 'Invalid notices.');
      for (const id of ids) await db.query('UPDATE library_notifications SET read_at=$1 WHERE id=$2 AND user_id=$3 AND read_at IS NULL', [now(), id, userId]);
    }
    return list(userId);
  }
  const purge = () => db.query('DELETE FROM library_notifications WHERE created_at<$1', [cutoff()]);

  async function follows(userId) {
    return (await db.query('SELECT kind,value FROM library_follows WHERE user_id=$1 ORDER BY created_at,value', [userId])).map(row => ({ kind: row.kind, value: row.value }));
  }
  async function follow(userId, input) {
    const { kind, value } = valid(cleanFollow, input), current = await follows(userId);
    if (current.some(item => item.kind === kind && item.value === value)) return current;
    if (current.length >= FOLLOW_LIMIT) fail(409, 'You can follow at most 100 authors and collections.');
    await db.query('INSERT INTO library_follows(user_id,kind,value,created_at) VALUES($1,$2,$3,$4) ON CONFLICT DO NOTHING', [userId, kind, value, now()]);
    return follows(userId);
  }
  async function unfollow(userId, input) {
    const { kind, value } = valid(cleanFollow, input);
    await db.query('DELETE FROM library_follows WHERE user_id=$1 AND kind=$2 AND value=$3', [userId, kind, value]);
    return follows(userId);
  }

  /** Tells people who follow a new book's author or collection. Each person gets one notice; the author wins. */
  async function newBook(book, exceptUserId = null) {
    const rows = await db.query("SELECT f.user_id,f.kind FROM library_follows f JOIN library_users u ON u.id=f.user_id WHERE u.active=1 AND ((f.kind='author' AND f.value=$1) OR (f.kind='collection' AND f.value=$2))", [book.author, book.category]);
    const people = new Map();
    for (const row of rows) if (!people.has(row.user_id) || row.kind === 'author') people.set(row.user_id, row.kind);
    for (const [userId, kind] of people) {
      if (userId === exceptUserId) continue;
      await notify(userId, 'new-book', kind === 'author' ? NOTICE_TEXT.newByAuthor : NOTICE_TEXT.newInCollection, { title: book.title, author: book.author, collection: book.category }, { bookId: book.id });
    }
  }

  // Recommendations sent today by each employee; the limit stops a colleague's inbox being flooded.
  const sent = new Map();
  async function recommend(sender, input) {
    const { employeeId, bookId, note } = valid(cleanRecommendation, input);
    const [recipient] = await db.query('SELECT id,active FROM library_users WHERE employee_id=$1', [employeeId]);
    if (!recipient || !Number(recipient.active)) fail(404, 'No active employee has that ID.');
    if (recipient.id === sender.id) fail(400, 'Choose a colleague, not yourself.');
    const [book] = await db.query('SELECT id,title,active FROM library_books WHERE id=$1', [bookId]);
    if (!book || !Number(book.active)) fail(404, 'Book unavailable.');
    const day = now().slice(0, 10), tally = sent.get(sender.id), count = tally?.day === day ? tally.count : 0;
    if (count >= RECOMMEND_DAILY) fail(429, 'You can recommend up to 20 books a day. Try again tomorrow.');
    sent.set(sender.id, { day, count: count + 1 });
    await notify(recipient.id, 'recommend', NOTICE_TEXT.recommend, { from: reviewerName(sender.name), title: book.title, note }, { bookId: book.id });
  }

  return { add, notify, list, markRead, purge, follows, follow, unfollow, newBook, recommend };
}
