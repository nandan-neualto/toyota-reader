// Interface languages. Screens are written in English; each other language has a dictionary keyed by the English text,
// so a phrase that has not been translated yet simply shows in English.

export const LOCALES = ['en', 'hi', 'kn'];
export const LOCALE_NAMES = { en: 'English', hi: 'हिन्दी', kn: 'ಕನ್ನಡ' };
export const INTL_LOCALES = { en: 'en-IN', hi: 'hi-IN', kn: 'kn-IN' };
export const isLocale = value => LOCALES.includes(value);
/** Marks English text for translation where it is defined (for example in a list of labels); t() translates it where it is shown. */
export const msg = text => text;

/** Validates a language chosen by an employee. Throws an Error whose message can be shown as is. */
export function cleanLocale(value) {
  if (!isLocale(value)) throw new Error('Choose English, Hindi or Kannada.');
  return value;
}

/** The language a browser asks for, if the library has it; English otherwise. */
export function preferredLocale(languages = []) {
  for (const tag of languages) {
    const base = String(tag).toLowerCase().split('-')[0];
    if (isLocale(base)) return base;
  }
  return 'en';
}

const rules = new Map();
/** CLDR plural category ("one", "other", …) for a count in a language. */
export function pluralCategory(locale, count) {
  const key = INTL_LOCALES[locale] ?? 'en-IN';
  if (!rules.has(key)) rules.set(key, new Intl.PluralRules(key));
  return rules.get(key).select(count);
}

/** The {placeholder} names a message uses, sorted, without repeats. */
export function placeholders(text) {
  return [...new Set([...String(text).matchAll(/\{(\w+)\}/g)].map(match => match[1]))].sort();
}

/** Fills {name} placeholders; numbers are written in the language's own style. */
export function fill(template, vars = {}, locale = 'en') {
  return String(template).replace(/\{(\w+)\}/g, (whole, name) => {
    if (!(name in vars)) return whole;
    const value = vars[name];
    return typeof value === 'number' ? formatNumber(value, locale) : String(value);
  });
}

const numberFormats = new Map();
export function formatNumber(value, locale = 'en') {
  const key = INTL_LOCALES[locale] ?? 'en-IN';
  if (!numberFormats.has(key)) numberFormats.set(key, new Intl.NumberFormat(key, { maximumFractionDigits: 1 }));
  return numberFormats.get(key).format(value);
}

/** Formats a date (ISO string or Date) for the language. */
export function formatDate(value, locale = 'en', options = { day: 'numeric', month: 'short', year: 'numeric' }) {
  const date = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(date.getTime())) return '';
  return date.toLocaleDateString(INTL_LOCALES[locale] ?? 'en-IN', options);
}

/** Looks up a message. Missing or empty translations fall back to the English text. */
export function translate(dictionary, locale, key, vars) {
  const entry = locale === 'en' ? undefined : dictionary?.[key];
  const text = typeof entry === 'string' && entry ? entry : key;
  return fill(text, vars, locale);
}

/**
 * Looks up a message that depends on a count. The English singular and plural are given in the code; the dictionary
 * entry for the plural holds the language's own forms, for example {"one": "…", "other": "…"}.
 */
export function translatePlural(dictionary, locale, count, one, other, vars = {}) {
  const values = { count, ...vars };
  if (locale === 'en') return fill(count === 1 ? one : other, values, locale);
  const entry = dictionary?.[other];
  if (entry && typeof entry === 'object') {
    const form = entry[pluralCategory(locale, count)] || entry.other;
    if (form) return fill(form, values, locale);
  }
  if (typeof entry === 'string' && entry) return fill(entry, values, locale);
  return fill(count === 1 ? one : other, values, locale);
}

/** Checks a dictionary against the English catalogue: missing phrases, and translations whose placeholders differ. */
export function checkDictionary(catalogue, dictionary) {
  const missing = [], mismatched = [];
  for (const [key, english] of Object.entries(catalogue)) {
    const entry = dictionary[key];
    if (entry === undefined || entry === '') { missing.push(key); continue; }
    // A plural form may leave out {count} (for example "one book"), but must keep every other placeholder.
    const plural = typeof english === 'object', without = names => names.filter(name => !plural || name !== 'count').join(',');
    const expected = without(placeholders(plural ? english.other : key));
    const forms = typeof entry === 'object' ? Object.values(entry) : [entry];
    if (forms.some(form => without(placeholders(form)) !== expected)) mismatched.push(key);
  }
  const extra = Object.keys(dictionary).filter(key => !(key in catalogue));
  return { missing, mismatched, extra };
}
