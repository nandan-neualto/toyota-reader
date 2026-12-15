// Ratings and reviews, book suggestions and yearly reading goals.
// Colleagues see a reviewer's first name and last initial; administrators can hide a review without deleting it.
import { randomUUID } from 'node:crypto';
import { NOTICE_TEXT } from '../lib/notifications.mjs';
import { OPEN_SUGGESTIONS, SUGGESTION_LABELS, cleanGoal, cleanReview, cleanSuggestion, cleanSuggestionUpdate, reviewerName } from '../lib/feedback.mjs';

export function createFeedback({ db, now, fail, audit, notify = null }) {
  const valid = (clean, input) => { try { return clean(input); } catch (error) { fail(400, error.message); } };
  const round = value => Math.round(Number(value) * 10) / 10;
  async function readableBook(user, bookId) {
    const [book] = await db.query('SELECT id,title,active FROM library_books WHERE id=$1', [bookId]);
    if (!book || (!Number(book.active) && user.role !== 'admin')) fail(404, 'Book unavailable.');
    return book;
  }

  /** Average rating and number of ratings for every rated book, keyed by book id. */
  async function ratings() {
    const rows = await db.query('SELECT book_id,AVG(rating) AS average,COUNT(*) AS total FROM library_reviews WHERE hidden=0 GROUP BY book_id');
    return new Map(rows.map(row => [row.book_id, { average: round(row.average), count: Number(row.total) }]));
  }

  async function reviews(user, bookId) {
    await readableBook(user, bookId);
    const rows = await db.query(`SELECT r.user_id,r.rating,r.review,r.hidden,r.updated_at,u.name FROM library_reviews r JOIN library_users u ON u.id=r.user_id
      WHERE r.book_id=$1 AND (r.hidden=0 OR r.user_id=$2) ORDER BY CASE WHEN r.review='' THEN 1 ELSE 0 END,r.updated_at DESC LIMIT 200`, [bookId, user.id]);
    const shown = rows.filter(row => !Number(row.hidden));
    const own = rows.find(row => row.user_id === user.id);
    return {
      summary: { average: shown.length ? round(shown.reduce((sum, row) => sum + Number(row.rating), 0) / shown.length) : 0, count: shown.length },
      reviews: rows.filter(row => row.review).map(row => ({ name: reviewerName(row.name), rating: Number(row.rating), review: row.review, updatedAt: row.updated_at, mine: row.user_id === user.id, ...(row.user_id === user.id && Number(row.hidden) ? { hidden: true } : {}) })),
      mine: own ? { rating: Number(own.rating), review: own.review, hidden: !!Number(own.hidden) } : null,
    };
  }
  /** Saves the employee's rating; an administrator's decision to hide the review stands when it is edited. */
  async function saveReview(user, bookId, input) {
    await readableBook(user, bookId);
    const { rating, review } = valid(cleanReview, input), at = now();
    await db.query(`INSERT INTO library_reviews(user_id,book_id,rating,review,hidden,created_at,updated_at) VALUES($1,$2,$3,$4,0,$5,$5)
      ON CONFLICT(user_id,book_id) DO UPDATE SET rating=excluded.rating,review=excluded.review,updated_at=excluded.updated_at`, [user.id, bookId, rating, review, at]);
    return reviews(user, bookId);
  }
  async function deleteReview(user, bookId) {
    await db.query('DELETE FROM library_reviews WHERE user_id=$1 AND book_id=$2', [user.id, bookId]);
    return reviews(user, bookId);
  }
  async function adminReviews() {
    const rows = await db.query(`SELECT r.user_id,r.book_id,r.rating,r.review,r.hidden,r.updated_at,u.name,u.employee_id,b.title FROM library_reviews r
      JOIN library_users u ON u.id=r.user_id JOIN library_books b ON b.id=r.book_id WHERE r.review<>'' ORDER BY r.updated_at DESC LIMIT 500`);
    return rows.map(row => ({ bookId: row.book_id, userId: row.user_id, title: row.title, employee: `${row.name} (${row.employee_id})`, rating: Number(row.rating), review: row.review, hidden: !!Number(row.hidden), updatedAt: row.updated_at }));
  }
  async function setHidden(admin, bookId, userId, hidden) {
    const [row] = await db.query('SELECT b.title,u.name,u.employee_id FROM library_reviews r JOIN library_books b ON b.id=r.book_id JOIN library_users u ON u.id=r.user_id WHERE r.book_id=$1 AND r.user_id=$2', [bookId, userId]);
    if (!row) fail(404, 'Review not found.');
    await db.query('UPDATE library_reviews SET hidden=$1 WHERE book_id=$2 AND user_id=$3', [hidden ? 1 : 0, bookId, userId]);
    await audit(admin, hidden ? 'review.hide' : 'review.show', row.title, `${row.name} (${row.employee_id})`);
  }

  const publicSuggestion = row => ({ id: row.id, title: row.title, author: row.author, reason: row.reason, link: row.link, status: row.status, response: row.response, ...(row.book_id ? { bookId: row.book_id } : {}), notified: !!Number(row.notified), createdAt: row.created_at, updatedAt: row.updated_at });
  async function mySuggestions(userId) {
    return (await db.query('SELECT * FROM library_suggestions WHERE user_id=$1 ORDER BY created_at DESC LIMIT 100', [userId])).map(publicSuggestion);
  }
  async function suggest(user, input) {
    const suggestion = valid(cleanSuggestion, input);
    const open = await db.query("SELECT title FROM library_suggestions WHERE user_id=$1 AND status IN ('new','ordered')", [user.id]);
    if (open.length >= OPEN_SUGGESTIONS) fail(409, `You can have ${OPEN_SUGGESTIONS} suggestions waiting for an answer at a time.`);
    if (open.some(row => row.title.toLocaleLowerCase() === suggestion.title.toLocaleLowerCase())) fail(409, 'You have already suggested this book.');
    const at = now();
    await db.query("INSERT INTO library_suggestions(id,user_id,title,author,reason,link,status,response,book_id,notified,created_at,updated_at) VALUES($1,$2,$3,$4,$5,$6,'new','',NULL,1,$7,$7)",
      [randomUUID(), user.id, suggestion.title, suggestion.author, suggestion.reason, suggestion.link, at]);
    return mySuggestions(user.id);
  }
  /** A search that found nothing, added to the suggestions by an administrator. Their own suggestion limit doesn't apply. */
  async function suggestFromSearch(admin, query, searches) {
    const title = String(query || '').trim();
    const suggestion = valid(cleanSuggestion, { title: title.charAt(0).toLocaleUpperCase() + title.slice(1), reason: `Searched ${searches} ${searches === 1 ? 'time' : 'times'} without a result.` });
    const open = await db.query("SELECT title FROM library_suggestions WHERE status IN ('new','ordered')");
    if (open.some(row => row.title.toLocaleLowerCase() === suggestion.title.toLocaleLowerCase())) fail(409, 'This book is already in the suggestions.');
    const at = now();
    await db.query("INSERT INTO library_suggestions(id,user_id,title,author,reason,link,status,response,book_id,notified,created_at,updated_at) VALUES($1,$2,$3,'',$4,'','new','',NULL,1,$5,$5)", [randomUUID(), admin.id, suggestion.title, suggestion.reason, at]);
    await audit(admin, 'suggestion.add', suggestion.title, 'From searches that found nothing');
  }
  /** Employees can take back a suggestion the library has not answered yet. */
  async function withdraw(user, id) {
    const [row] = await db.query('SELECT status FROM library_suggestions WHERE id=$1 AND user_id=$2', [id, user.id]);
    if (!row) fail(404, 'Suggestion not found.');
    if (row.status !== 'new') fail(409, 'The library has already answered this suggestion.');
    await db.query('DELETE FROM library_suggestions WHERE id=$1', [id]);
    return mySuggestions(user.id);
  }
  async function seenSuggestion(user, id) {
    await db.query('UPDATE library_suggestions SET notified=1 WHERE id=$1 AND user_id=$2', [id, user.id]);
    return mySuggestions(user.id);
  }
  async function adminSuggestions() {
    const rows = await db.query(`SELECT s.*,u.name,u.employee_id,b.title AS book_title FROM library_suggestions s JOIN library_users u ON u.id=s.user_id
      LEFT JOIN library_books b ON b.id=s.book_id ORDER BY CASE s.status WHEN 'new' THEN 0 WHEN 'ordered' THEN 1 ELSE 2 END,s.created_at DESC LIMIT 1000`);
    // Several people asking for the same title is a strong signal, so each suggestion shows how many asked.
    const askers = new Map();
    for (const row of rows) { const key = row.title.toLocaleLowerCase(); askers.set(key, (askers.get(key) || 0) + 1); }
    return rows.map(row => ({ ...publicSuggestion(row), employee: `${row.name} (${row.employee_id})`, ...(row.book_title ? { bookTitle: row.book_title } : {}), askers: askers.get(row.title.toLocaleLowerCase()) }));
  }
  async function updateSuggestion(admin, id, input) {
    const update = valid(cleanSuggestionUpdate, input);
    const [row] = await db.query('SELECT * FROM library_suggestions WHERE id=$1', [id]);
    if (!row) fail(404, 'Suggestion not found.');
    if (update.bookId) { const [book] = await db.query('SELECT id FROM library_books WHERE id=$1', [update.bookId]); if (!book) fail(404, 'Book unavailable.'); }
    const changed = update.status !== row.status || update.response !== row.response || (update.bookId || null) !== (row.book_id || null);
    if (!changed) return;
    await db.query('UPDATE library_suggestions SET status=$1,response=$2,book_id=$3,notified=0,updated_at=$4 WHERE id=$5', [update.status, update.response, update.bookId, now(), id]);
    await audit(admin, 'suggestion.update', row.title, SUGGESTION_LABELS[update.status]);
    if (notify && row.user_id !== admin.id) await notify(row.user_id, 'suggestion', NOTICE_TEXT.suggestion, { title: row.title, status: update.status }, { bookId: update.bookId || null });
  }

  /** The employee's own ratings and reviews, for their stats, badges and data download. */
  async function myReviews(userId) {
    const rows = await db.query('SELECT r.book_id,r.rating,r.review,r.hidden,r.created_at,r.updated_at,b.title FROM library_reviews r JOIN library_books b ON b.id=r.book_id WHERE r.user_id=$1 ORDER BY r.created_at', [userId]);
    return rows.map(row => ({ bookId: row.book_id, title: row.title, rating: Number(row.rating), review: row.review, hidden: !!Number(row.hidden), createdAt: row.created_at, updatedAt: row.updated_at }));
  }
  async function goals(userId) {
    return (await db.query('SELECT year,books FROM library_goals WHERE user_id=$1 ORDER BY year', [userId])).map(row => ({ year: Number(row.year), books: Number(row.books) }));
  }
  async function goal(userId, year) {
    const [row] = await db.query('SELECT books FROM library_goals WHERE user_id=$1 AND year=$2', [userId, year]);
    return { year, books: row ? Number(row.books) : null };
  }
  async function setGoal(user, year, input) {
    const { books } = valid(cleanGoal, input);
    if (!books) await db.query('DELETE FROM library_goals WHERE user_id=$1 AND year=$2', [user.id, year]);
    else await db.query(`INSERT INTO library_goals(user_id,year,books,updated_at) VALUES($1,$2,$3,$4)
      ON CONFLICT(user_id,year) DO UPDATE SET books=excluded.books,updated_at=excluded.updated_at`, [user.id, year, books, now()]);
    return goal(user.id, year);
  }

  return { ratings, reviews, saveReview, deleteReview, adminReviews, setHidden, mySuggestions, suggest, withdraw, seenSuggestion, adminSuggestions, updateSuggestion, suggestFromSearch, goal, setGoal, myReviews, goals };
}
