import assert from 'node:assert/strict';
import { beforeEach, test } from 'vitest';
import { DEFAULT_SETTINGS, normalizeSettings } from '../shared/types';
import { createScript, deleteScript, getScript, loadScripts, loadSettings, saveScript, saveSettings } from '../src/lib/storage';

const data = new Map<string, string>();
const memoryStorage = {
  getItem: (key: string) => data.get(key) ?? null,
  setItem: (key: string, value: string) => { data.set(key, value); },
};

beforeEach(() => {
  data.clear();
  Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: memoryStorage });
});

test('seeds a helpful sample only on first use, not when the last script is deleted', () => {
  const initial = loadScripts();
  assert.equal(initial.length, 1);
  const sample = initial[0]!;
  assert.match(sample.content, /^# /m);
  assert.match(sample.content, /\[PAUSE\]/);
  assert.equal(deleteScript(sample.id), true);
  assert.deepEqual(loadScripts(), []);
  assert.equal(getScript(sample.id), undefined);
});

test('loads a newly created script and edits from persisted storage', () => {
  const script = createScript();
  assert.match(script.id, /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/);
  assert.equal(saveScript(script), true);
  assert.deepEqual(getScript(script.id), script);
  const edited = { ...script, title: 'My take', content: 'Hello, world!', updatedAt: script.updatedAt + 1 };
  assert.equal(saveScript(edited), true);
  assert.deepEqual(getScript(script.id), edited);
  assert.equal(loadScripts().filter(({ id }) => id === script.id).length, 1);
  assert.equal(deleteScript(script.id), true);
  assert.equal(getScript(script.id), undefined);
});

test('normalizes settings from storage and safely handles malformed JSON', () => {
  assert.deepEqual(loadSettings(), DEFAULT_SETTINGS);
  assert.equal(saveSettings({ ...DEFAULT_SETTINGS, marginPercent: 100, theme: 'amber' }), true);
  assert.deepEqual(loadSettings(), { ...DEFAULT_SETTINGS, marginPercent: 35, theme: 'amber' });
  for (const key of data.keys()) data.set(key, '{');
  assert.deepEqual(loadSettings(), DEFAULT_SETTINGS);
});

test('clamps finite numbers, rejects invalid types, and preserves valid booleans and enums', () => {
  assert.deepEqual(normalizeSettings({
    speedWpm: 0, fontSizePx: 120, lineHeight: 2.5, marginPercent: -2, guidePositionPercent: Infinity,
    guideVisible: false, mirrorX: true, mirrorY: 1, countdownSeconds: 0, theme: 'custom',
  }), {
    ...DEFAULT_SETTINGS, speedWpm: 40, fontSizePx: 96, lineHeight: 2, marginPercent: 0,
    guideVisible: false, mirrorX: true, countdownSeconds: 0,
  });
});

test('storage denial and quota failures do not crash; failed writes do not replace saved edits', () => {
  const script = { ...createScript(), content: 'Saved' };
  assert.equal(saveScript(script), true);
  Object.defineProperty(globalThis, 'localStorage', {
    configurable: true, value: { ...memoryStorage, setItem() { throw new Error('Quota exceeded'); } },
  });
  assert.equal(saveScript({ ...script, content: 'Not saved' }), false);
  assert.equal(getScript(script.id)?.content, 'Saved');
  Object.defineProperty(globalThis, 'localStorage', {
    configurable: true, get() { throw new Error('Storage blocked'); },
  });
  assert.equal(loadScripts().length, 1);
  assert.deepEqual(loadSettings(), DEFAULT_SETTINGS);
  assert.equal(saveSettings(DEFAULT_SETTINGS), false);
});
