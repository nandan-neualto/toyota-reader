import test from 'node:test';
import assert from 'node:assert/strict';
import {cleanHighlights, highlightSegments, paragraphOffsets, sortHighlights} from '../lib/highlights.mjs';
import {buildNotesExport} from '../lib/personal-notes.mjs';
import {cleanReaderSettings, DEFAULT_READER_SETTINGS, readReaderSettings} from '../lib/reader-settings.mjs';

const at = '2026-12-10T08:00:00.000Z';
const epub = {id: 'h1', cfi: 'epubcfi(/6/4!/4/2,/1:0,/1:20)', text: 'A passage', color: 'yellow', note: '', createdAt: at};
const pdf = {id: 'h2', page: 3, start: 10, end: 24, text: 'Another one', color: 'blue', note: 'Ask the team', createdAt: at};

test('valid EPUB and PDF highlights pass and keep only known fields', () => {
  const [one, two] = cleanHighlights([{...epub, extra: 'dropped'}, pdf]);
  assert.deepEqual(one, epub);
  assert.deepEqual(two, pdf);
  assert.equal(cleanHighlights([{...epub, note: undefined}])[0].note, '');
});

test('highlights are limited in number, size, colour and position', () => {
  const many = Array.from({length: 501}, (_, index) => ({...pdf, id: 'h' + index}));
  assert.throws(() => cleanHighlights(many), /500 highlights/);
  assert.throws(() => cleanHighlights({}), /500 highlights/);
  assert.throws(() => cleanHighlights([{...pdf, text: 'x'.repeat(1001)}]), /1,000 characters/);
  assert.throws(() => cleanHighlights([{...pdf, text: '   '}]), /1,000 characters/);
  assert.throws(() => cleanHighlights([{...pdf, note: 'x'.repeat(2001)}]), /2,000 characters/);
  assert.throws(() => cleanHighlights([{...pdf, color: 'red'}]), /yellow, green, blue or pink/);
  assert.throws(() => cleanHighlights([{...pdf, end: 10}]), /position/);
  assert.throws(() => cleanHighlights([{...pdf, page: 0}]), /position/);
  assert.throws(() => cleanHighlights([{...epub, cfi: 'javascript:alert(1)'}]), /position/);
  assert.throws(() => cleanHighlights([pdf, {...pdf}]), /Invalid highlight/);
  assert.throws(() => cleanHighlights([{...pdf, id: 'has space'}]), /Invalid highlight/);
  assert.throws(() => cleanHighlights([{...pdf, createdAt: 'yesterday'}]), /Invalid highlight/);
});

test('PDF highlights sort by page and place; EPUB ones keep the order they were made', () => {
  const later = {...epub, id: 'h3', createdAt: '2026-12-11T08:00:00.000Z'};
  const first = {...pdf, id: 'h4', page: 1};
  assert.deepEqual(sortHighlights([later, pdf, epub, first]).map(item => item.id), ['h1', 'h3', 'h4', 'h2']);
});

test('page text splits into paragraphs with offsets that point back into the page', () => {
  const text = 'First line.\n\nSecond one\n  \nThird';
  const parts = paragraphOffsets(text);
  assert.deepEqual(parts.map(part => part.text), text.split(/\n\s*\n/));
  for (const part of parts) assert.equal(text.slice(part.offset, part.offset + part.text.length), part.text);
  assert.deepEqual(paragraphOffsets(''), []);
});

test('a paragraph is split into plain and highlighted parts, clipped to the paragraph', () => {
  const mark = {...pdf, start: 15, end: 30};
  const parts = highlightSegments('Hello there, world', 10, [mark]);
  assert.deepEqual(parts.map(part => [part.text, !!part.highlight]), [['Hello', false], [' there, world', true]]);
  assert.equal(parts.map(part => part.text).join(''), 'Hello there, world');
  assert.deepEqual(highlightSegments('Untouched', 100, [mark]).map(part => part.text), ['Untouched']);
  const blue = {...mark, id: 'b', start: 12, end: 14}, pink = {...mark, id: 'p', color: 'pink', start: 13, end: 16};
  assert.deepEqual(highlightSegments('abcdefg', 10, [blue, pink]).map(part => [part.text, part.highlight?.id ?? null]), [['ab', null], ['c', 'b'], ['def', 'p'], ['g', null]]);
});

test('the notes download lists highlights with their notes and pages', () => {
  const result = buildNotesExport({title: 'Book', author: 'Author', format: 'pdf'}, {notes: '', bookmarks: [], highlights: [pdf]});
  assert.ok(result.text.includes('HIGHLIGHTS (1)'));
  assert.ok(result.text.includes('1. “Another one” (page 3)\nNote: Ask the team'));
  const empty = buildNotesExport({title: 'Book', author: 'Author', format: 'epub'}, {notes: '', bookmarks: []});
  assert.ok(empty.text.includes('(No highlights yet.)'));
});

test('reading settings accept the listed choices and fall back to defaults', () => {
  assert.deepEqual(cleanReaderSettings({}), DEFAULT_READER_SETTINGS);
  assert.deepEqual(cleanReaderSettings({font: 'dyslexic', spacing: 3, margins: 1, justify: true, ruler: true, spread: false}), {font: 'dyslexic', spacing: 3, margins: 1, justify: true, ruler: true, spread: false});
  assert.throws(() => cleanReaderSettings({font: 'Comic Sans'}), /listed fonts/);
  assert.throws(() => cleanReaderSettings({spacing: 4}), /small, medium or large/);
  assert.throws(() => cleanReaderSettings({ruler: 'yes'}), /Invalid/);
  assert.deepEqual(readReaderSettings('not json'), DEFAULT_READER_SETTINGS);
  assert.equal(readReaderSettings(JSON.stringify({font: 'sans'})).font, 'sans');
});
