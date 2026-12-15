// Each employee's notices, as Libby and Koha keep them: answers to suggestions, copies that are ready, books colleagues
// recommend, new books by authors or in collections they follow, and new learning paths.
// Notices are stored as English templates with their values, and translated where they are shown.
import { msg } from './i18n.mjs';

export const NOTICE_DAYS = 90;
export const NOTICE_LIST = 60;
export const RECOMMEND_DAILY = 20;
export const FOLLOW_LIMIT = 100;
export const NOTE_LENGTH = 280;
const BOOK_ID = /^[\w-]{1,120}$/;

export const NOTICE_TEXT = {
  suggestion: msg("The library answered your suggestion “{title}”"),
  readyDigital: msg("“{title}” is ready: your loan has started"),
  readyPrint: msg("A copy of “{title}” is set aside for you"),
  recommend: msg("{from} recommends “{title}”"),
  newByAuthor: msg("New by {author}: “{title}”"),
  newInCollection: msg("New in {collection}: “{title}”"),
  path: msg("New learning path: “{title}”"),
};

/** Validates following an author or a collection. Throws an Error whose message can be shown as is. */
export function cleanFollow(input) {
  if (!input || typeof input !== 'object') throw new Error('Invalid follow.');
  if (input.kind !== 'author' && input.kind !== 'collection') throw new Error('Follow an author or a collection.');
  const value = typeof input.value === 'string' ? input.value.trim() : '';
  if (!value || value.length > 200) throw new Error('Choose an author or collection to follow.');
  return { kind: input.kind, value };
}

/** Validates a book recommendation to a colleague. Throws an Error whose message can be shown as is. */
export function cleanRecommendation(input) {
  if (!input || typeof input !== 'object') throw new Error('Invalid recommendation.');
  const employeeId = typeof input.employeeId === 'string' ? input.employeeId.trim().toUpperCase() : '';
  if (!employeeId || employeeId.length > 40) throw new Error('Enter your colleague’s employee ID.');
  if (typeof input.bookId !== 'string' || !BOOK_ID.test(input.bookId)) throw new Error('Choose a book from the catalogue.');
  const note = typeof input.note === 'string' ? input.note.trim() : '';
  if (note.length > NOTE_LENGTH) throw new Error('Use at most 280 characters for the note.');
  return { employeeId, bookId: input.bookId, note };
}

/** Reads a stored notice's values; anything unreadable is treated as none. */
export function readNoticeVars(value) {
  try { const parsed = JSON.parse(value || '{}'); return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : {}; } catch { return {}; }
}
