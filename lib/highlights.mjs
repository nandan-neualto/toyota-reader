// Highlights, as Kindle and Libby keep them: a passage in one of four colours, with an optional note.
// They are stored on the employee's reading record for the book, so they sync and resolve conflicts with it.
// An EPUB highlight is a CFI range; a PDF highlight is a stretch of one page's text, by character offsets.

export const HIGHLIGHT_COLORS = ['yellow', 'green', 'blue', 'pink'];
export const HIGHLIGHT_LIMIT = 500;
export const HIGHLIGHT_TEXT = 1000;
export const HIGHLIGHT_NOTE = 2000;
const CFI = /^epubcfi\([\s\S]+\)$/;
const whole = (value, max) => Number.isInteger(value) && value >= 0 && value <= max;

/** Validates a book's highlights. Throws an Error whose message can be shown as is. */
export function cleanHighlights(input) {
  if (!Array.isArray(input) || input.length > HIGHLIGHT_LIMIT) throw new Error('Use at most 500 highlights per book.');
  const ids = new Set();
  return input.map(item => {
    if (!item || typeof item !== 'object' || Array.isArray(item)) throw new Error('Invalid highlight.');
    if (typeof item.id !== 'string' || !/^[\w-]{1,64}$/.test(item.id) || ids.has(item.id)) throw new Error('Invalid highlight.');
    ids.add(item.id);
    if (!HIGHLIGHT_COLORS.includes(item.color)) throw new Error('Choose yellow, green, blue or pink.');
    if (typeof item.text !== 'string' || !item.text.trim() || item.text.length > HIGHLIGHT_TEXT) throw new Error('A highlight can hold up to 1,000 characters.');
    const note = item.note ?? '';
    if (typeof note !== 'string' || note.length > HIGHLIGHT_NOTE) throw new Error('Use at most 2,000 characters for a highlight’s note.');
    if (typeof item.createdAt !== 'string' || !Number.isFinite(Date.parse(item.createdAt))) throw new Error('Invalid highlight.');
    let place;
    if (typeof item.cfi === 'string' && item.cfi) {
      if (item.cfi.length > 2048 || !CFI.test(item.cfi)) throw new Error('Invalid highlight position.');
      place = { cfi: item.cfi };
    } else {
      if (!whole(item.page, 1000000) || item.page < 1 || !whole(item.start, 1000000) || !whole(item.end, 1000000) || item.end <= item.start) throw new Error('Invalid highlight position.');
      place = { page: item.page, start: item.start, end: item.end };
    }
    return { id: item.id, ...place, text: item.text, color: item.color, note, createdAt: new Date(item.createdAt).toISOString() };
  });
}

/** PDF highlights by page and position; EPUB highlights in the order they were made. */
export function sortHighlights(list = []) {
  return [...list].sort((a, b) => (a.page ?? 0) - (b.page ?? 0) || (a.start ?? 0) - (b.start ?? 0) || a.createdAt.localeCompare(b.createdAt));
}

/** Splits one paragraph of page text into plain and highlighted parts. Overlapping highlights: the later one wins. */
export function highlightSegments(text, offset, highlights = []) {
  const end = offset + text.length, marks = new Array(text.length).fill(null);
  for (const item of highlights) {
    if (item.end <= offset || item.start >= end) continue;
    for (let index = Math.max(item.start, offset); index < Math.min(item.end, end); index++) marks[index - offset] = item;
  }
  const parts = [];
  for (let index = 0; index < text.length; index++) {
    const last = parts[parts.length - 1];
    if (last && last.highlight === marks[index]) last.text += text[index];
    else parts.push({ text: text[index], highlight: marks[index] });
  }
  return parts;
}

/** Each paragraph of a page's text with where it starts, so selections and highlights can be placed by offset. */
export function paragraphOffsets(text) {
  const result = [], pattern = /\n\s*\n/g;
  let start = 0, match;
  while ((match = pattern.exec(text))) { result.push({ text: text.slice(start, match.index), offset: start }); start = match.index + match[0].length; }
  result.push({ text: text.slice(start), offset: start });
  return text ? result : [];
}
