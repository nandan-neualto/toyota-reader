// Ratings and reviews, book suggestions and yearly reading goals: rules shared by the server and the reader.

export const SUGGESTION_STATUSES = ['new', 'ordered', 'added', 'declined'];
export const SUGGESTION_LABELS = { new: 'Received', ordered: 'Being bought', added: 'In the library', declined: 'Not this time' };
export const OPEN_SUGGESTIONS = 10;
export const MAX_GOAL = 365;

const line = (value, label, max, required = false) => {
  const clean = typeof value === 'string' ? value.replace(/\s+/g, ' ').trim() : '';
  if (required && !clean) throw new Error(`Add ${label}.`);
  if (clean.length > max) throw new Error(`Keep ${label} under ${max} characters.`);
  return clean;
};
// Longer text keeps its paragraphs but not runs of blank lines.
const paragraphs = (value, label, max) => {
  const clean = typeof value === 'string' ? value.replace(/\r\n?/g, '\n').replace(/[ \t]+/g, ' ').replace(/\n{3,}/g, '\n\n').trim() : '';
  if (clean.length > max) throw new Error(`Keep ${label} under ${max} characters.`);
  return clean;
};

/** A star rating from 1 to 5 with an optional short review. Throws an Error whose message can be shown as is. */
export function cleanReview(input) {
  if (!input || typeof input !== 'object' || Array.isArray(input)) throw new Error('Invalid review.');
  const rating = Number(input.rating);
  if (!Number.isInteger(rating) || rating < 1 || rating > 5) throw new Error('Choose from 1 to 5 stars.');
  return { rating, review: paragraphs(input.review, 'the review', 2000) };
}

/** A book an employee would like the library to get. */
export function cleanSuggestion(input) {
  if (!input || typeof input !== 'object' || Array.isArray(input)) throw new Error('Invalid suggestion.');
  const link = line(input.link, 'the link', 500);
  if (link && !/^https?:\/\/[^\s]+$/i.test(link)) throw new Error('Use a web link that starts with http:// or https://, or leave it empty.');
  return { title: line(input.title, 'the title', 200, true), author: line(input.author, 'the author', 200), reason: paragraphs(input.reason, 'the reason', 1000), link };
}

/** An administrator's answer to a suggestion. */
export function cleanSuggestionUpdate(input) {
  if (!input || typeof input !== 'object' || Array.isArray(input)) throw new Error('Invalid update.');
  if (!SUGGESTION_STATUSES.includes(input.status)) throw new Error('Choose a status.');
  const bookId = typeof input.bookId === 'string' && input.bookId.trim() ? line(input.bookId, 'the book', 120) : null;
  return { status: input.status, response: paragraphs(input.response, 'the reply', 1000), bookId };
}

/** How many books an employee means to finish this year; 0 removes the goal. */
export function cleanGoal(input) {
  const books = Number(input?.books);
  if (!Number.isInteger(books) || books < 0 || books > MAX_GOAL) throw new Error(`Choose a goal from 1 to ${MAX_GOAL} books, or 0 to remove it.`);
  return { books };
}

/** How a reviewer is shown to colleagues: first name and the initial of the last name. */
export function reviewerName(name) {
  const parts = String(name || '').trim().split(/\s+/).filter(Boolean);
  if (!parts.length) return 'A colleague';
  return parts.length === 1 ? parts[0] : `${parts[0]} ${parts[parts.length - 1][0].toLocaleUpperCase()}.`;
}

/** When a record was finished: its completion time, or for books finished before that was kept, its last reading time. */
export const finishedAt = record => (record?.completed ? record.completedAt || record.lastReadAt || record.updatedAt || '' : '');

/** Books finished in a calendar year, from an employee's reading records. */
export function finishedIn(records, year) {
  const prefix = String(year);
  return Object.values(records || {}).filter(record => finishedAt(record).startsWith(prefix)).length;
}

/** Progress toward a yearly goal, with how far along the year is for a fair comparison. */
export function goalProgress(goal, finished, today = new Date()) {
  if (!goal) return null;
  const start = Date.UTC(today.getUTCFullYear(), 0, 1), end = Date.UTC(today.getUTCFullYear() + 1, 0, 1);
  const expected = Math.floor(goal * (today.getTime() - start) / (end - start));
  return { goal, finished, percent: Math.min(100, Math.round(finished / goal * 100)), ahead: finished - expected, done: finished >= goal };
}
