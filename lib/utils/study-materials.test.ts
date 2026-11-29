import assert from 'node:assert/strict';
import test from 'node:test';
// @ts-expect-error Node's type-stripping runner requires the source extension.
import { parseSingleStudyMaterial, parseStudyMaterials, serializeStudyMaterials } from './study-materials.ts';

test('parses JSON-encoded study material strings with titles from the database', () => {
  const parsed = parseStudyMaterials([
    JSON.stringify({ url: 'https://quizlet.com/123', title: 'Brain Flashcards' }),
    '  {"url":"https://docs.google.com/document/d/abc","title":"Study Guide"}  ',
    JSON.stringify(JSON.stringify({ url: 'https://example.com', title: 'Nested Name' })),
    'https://khanacademy.org/biology',
  ]);
  assert.deepEqual(parsed, [
    { url: 'https://quizlet.com/123', title: 'Brain Flashcards' },
    { url: 'https://docs.google.com/document/d/abc', title: 'Study Guide' },
    { url: 'https://example.com', title: 'Nested Name' },
    { url: 'https://khanacademy.org/biology' },
  ]);
});

test('serializing and parsing study materials preserves custom titles and normalizes URLs', () => {
  const serialized = serializeStudyMaterials([
    { url: 'quizlet.com/123', title: '  Brain Flashcards  ' },
    { url: 'https://example.com', title: '   ' },
    { url: '   ', title: 'Ignored blank URL' },
  ]);
  assert.deepEqual(serialized, [
    '{"url":"https://quizlet.com/123","title":"Brain Flashcards"}',
    '{"url":"https://example.com"}',
  ]);
  assert.deepEqual(parseStudyMaterials(serialized), [
    { url: 'https://quizlet.com/123', title: 'Brain Flashcards' },
    { url: 'https://example.com' },
  ]);
});

test('single material parser handles plain URLs, label/name fallbacks, and empty inputs', () => {
  assert.deepEqual(parseSingleStudyMaterial({ url: 'https://example.com', label: 'Packet' }), {
    url: 'https://example.com',
    title: 'Packet',
  });
  assert.equal(parseSingleStudyMaterial(''), null);
  assert.equal(parseSingleStudyMaterial({ url: '  ', title: 'No URL' }), null);
});
