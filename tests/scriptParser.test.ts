import assert from 'node:assert/strict';
import { test } from 'vitest';
import { parseScript } from '../shared/scriptParser';

test('parses headings and paragraphs in document order with deterministic, distinct IDs', () => {
  const content = '# Opening\r\nFirst line\r\nSecond line\r\n  \r\n## Retake\r\nLast line\r\n## Retake';
  const parsed = parseScript(content);
  assert.deepEqual(parsed.blocks.map(({ kind, blockIndex, text }) => [kind, blockIndex, text]), [
    ['section', 0, 'Opening'],
    ['paragraph', 1, 'First line\nSecond line'],
    ['section', 2, 'Retake'],
    ['paragraph', 3, 'Last line'],
    ['section', 4, 'Retake'],
  ]);
  assert.deepEqual(parsed.sections.map(({ title, blockIndex }) => [title, blockIndex]), [
    ['Opening', 0], ['Retake', 2], ['Retake', 4],
  ]);
  assert.deepEqual(parseScript(content).blocks.map(({ id }) => id), parsed.blocks.map(({ id }) => id));
  assert.equal(new Set(parsed.blocks.map(({ id }) => id)).size, 5);
  assert.equal(parsed.totalSpokenWords, 6);
});

test('unrelated paragraph insertions change section positions but not their IDs', () => {
  const before = parseScript('# Opening\n\nHello.\n\n## Retake');
  const after = parseScript('New paragraph.\n\n# Opening\n\nHello.\n\n## Retake');
  assert.deepEqual(after.sections.map(({ id }) => id), before.sections.map(({ id }) => id));
  assert.deepEqual(after.sections.map(({ blockIndex }) => blockIndex), [1, 3]);
});

test('tokenizes uppercase cues inline but counts lowercase bracketed text as spoken', () => {
  const parsed = parseScript('Hello [LOOK AT CAMERA] world [PAUSE] [aside].');
  assert.deepEqual(parsed.blocks[0]?.tokens, [
    { kind: 'text', text: 'Hello ' },
    { kind: 'cue', text: 'LOOK AT CAMERA' },
    { kind: 'text', text: ' world ' },
    { kind: 'cue', text: 'PAUSE' },
    { kind: 'text', text: ' [aside].' },
  ]);
  assert.equal(parsed.totalSpokenWords, 3);
});

test('counts Unicode words but ignores sentence punctuation and visual-only blocks', () => {
  assert.equal(parseScript('# Intro\n\n[PAUSE]\n\nC’est bien — très bien!').totalSpokenWords, 4);
  assert.equal(parseScript('[SMILE]...').totalSpokenWords, 0);
});

test('ignores empty lines and leaves unsupported heading syntax and unmatched brackets as prose', () => {
  assert.deepEqual(parseScript(' \n \t\n'), { blocks: [], sections: [], totalSpokenWords: 0 });
  const parsed = parseScript('### A title\n[WAIT');
  assert.equal(parsed.blocks[0]?.kind, 'paragraph');
  assert.equal(parsed.totalSpokenWords, 3);
});
