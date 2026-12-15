// Series and tags, as Calibre and Kavita keep them: a book can belong to one series (with its number in it) and carry a
// few tags besides its collection.

export const SERIES_LENGTH = 120;
export const TAG_LIMIT = 10;
export const TAG_LENGTH = 40;

/** Validates a series name and the book's number in it; an empty name clears both. Throws an Error whose message can be shown as is. */
export function cleanSeries(name, index) {
  const series = typeof name === 'string' ? name.trim().replace(/\s+/g, ' ') : '';
  if (series.length > SERIES_LENGTH) throw new Error('Use at most 120 characters for the series.');
  if (!series) return { series: null, seriesIndex: null };
  if (index === undefined || index === null || index === '') return { series, seriesIndex: null };
  const number = Number(index);
  if (!Number.isFinite(number) || number < 0 || number > 9999 || Math.round(number * 10) !== number * 10) throw new Error('The number in the series must be between 0 and 9999, with at most one decimal.');
  return { series, seriesIndex: number };
}

/** Cleans a tag list: trimmed, no repeats (ignoring case), at most 10 of up to 40 characters. */
export function cleanTags(input) {
  if (input === undefined || input === null) return [];
  if (!Array.isArray(input)) throw new Error('Invalid tags.');
  const seen = new Set(), tags = [];
  for (const value of input) {
    if (typeof value !== 'string') throw new Error('Invalid tags.');
    const tag = value.trim().replace(/\s+/g, ' ');
    if (!tag) continue;
    if (tag.length > TAG_LENGTH) throw new Error('Use at most 40 characters for each tag.');
    const key = tag.toLocaleLowerCase();
    if (seen.has(key)) continue;
    seen.add(key); tags.push(tag);
  }
  if (tags.length > TAG_LIMIT) throw new Error('Use at most 10 tags for a book.');
  return tags;
}

/** Reads tags stored as JSON; anything unreadable is treated as no tags. */
export function readTags(value) {
  if (!value) return [];
  try { const parsed = JSON.parse(value); return Array.isArray(parsed) ? parsed.filter(tag => typeof tag === 'string') : []; } catch { return []; }
}

/** Splits text typed into a tags field ("lean, kaizen; safety") into tags. */
export const splitTags = text => String(text ?? '').split(/[,;\n]/).map(tag => tag.trim()).filter(Boolean);

/** Other books in the same series, in reading order; books without a number come last, by title. */
export function seriesBooks(books, book) {
  if (!book?.series) return [];
  const key = book.series.toLocaleLowerCase();
  return books.filter(item => item.series?.toLocaleLowerCase() === key)
    .sort((a, b) => (a.seriesIndex ?? Infinity) - (b.seriesIndex ?? Infinity) || a.title.localeCompare(b.title));
}

/** The next book in the series after this one, if there is one. */
export function nextInSeries(books, book) {
  const list = seriesBooks(books, book), position = list.findIndex(item => item.id === book.id);
  return position >= 0 && position < list.length - 1 ? list[position + 1] : null;
}
