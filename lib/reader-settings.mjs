// How an employee likes to read: font, spacing, margins and a few display options. Saved with the account,
// so they follow the employee from one screen to another; guests keep them on the device.

export const READER_FONTS = ['book', 'serif', 'sans', 'hyperlegible', 'dyslexic'];
export const DEFAULT_READER_SETTINGS = { font: 'book', spacing: 2, margins: 2, justify: false, ruler: false, spread: true };

/** CSS for each font choice; "book" keeps the book's own typeface. */
export const READER_FONT_STACKS = {
  book: '',
  serif: "Georgia, 'Noto Serif', 'Times New Roman', serif",
  sans: "Inter, Arial, 'Noto Sans Devanagari', 'Noto Sans Kannada', sans-serif",
  hyperlegible: "'Atkinson Hyperlegible', Inter, Arial, sans-serif",
  dyslexic: "OpenDyslexic, 'Atkinson Hyperlegible', Arial, sans-serif",
};
// Medium spacing and margins match how books looked before these settings existed.
export const READER_LINE_HEIGHTS = { 1: 1.45, 2: 1.8, 3: 2.15 };
/** Margins as CSS: either side of the e-book pages (stage), above and below e-book text (page), and either side of PDF text view (text). */
export const READER_MARGINS = {
  1: { stage: '0%', page: '16px', text: '16px' },
  2: { stage: '3%', page: '28px', text: 'clamp(22px, 8%, 65px)' },
  3: { stage: '9%', page: '36px', text: 'clamp(32px, 15%, 130px)' },
};

/** Validates reading settings; anything missing keeps its default. Throws an Error whose message can be shown as is. */
export function cleanReaderSettings(input) {
  if (!input || typeof input !== 'object' || Array.isArray(input)) throw new Error('Invalid reading settings.');
  const result = { ...DEFAULT_READER_SETTINGS };
  if (input.font !== undefined) {
    if (!READER_FONTS.includes(input.font)) throw new Error('Choose one of the listed fonts.');
    result.font = input.font;
  }
  for (const key of ['spacing', 'margins']) if (input[key] !== undefined) {
    if (![1, 2, 3].includes(input[key])) throw new Error('Choose small, medium or large.');
    result[key] = input[key];
  }
  for (const key of ['justify', 'ruler', 'spread']) if (input[key] !== undefined) {
    if (typeof input[key] !== 'boolean') throw new Error('Invalid reading settings.');
    result[key] = input[key];
  }
  return result;
}

/** Reads stored settings, falling back to the defaults for anything unreadable. */
export function readReaderSettings(value) {
  try { return cleanReaderSettings(typeof value === 'string' ? JSON.parse(value) : value ?? {}); }
  catch { return { ...DEFAULT_READER_SETTINGS }; }
}
