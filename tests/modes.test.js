import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  diffModes,
  fillModes,
  groupFeatures,
  isMode,
  overridesFromMap,
  resolveMode,
  sanitizeOverrides,
  topGroup,
} from '../scripts/rules/modes.js';

const features = [
  { id: 'cond.a', group: 'conditions', defaultMode: 'auto' },
  { id: 'cond.b', group: 'conditions', defaultMode: 'prompt' },
  { id: 'stance.x', group: 'stances', defaultMode: 'prompt' },
];

test('isMode accepts only the three modes', () => {
  assert.ok(isMode('auto') && isMode('prompt') && isMode('off'));
  assert.ok(!isMode('manual') && !isMode(undefined) && !isMode(3));
});

test('sanitizeOverrides drops invalid entries and non-objects', () => {
  assert.deepEqual(sanitizeOverrides({ a: 'auto', b: 'nope', c: 5 }), { a: 'auto' });
  assert.deepEqual(sanitizeOverrides(null), {});
  assert.deepEqual(sanitizeOverrides([]), {});
  assert.deepEqual(sanitizeOverrides('auto'), {});
});

test('resolveMode falls back to the default', () => {
  assert.equal(resolveMode({}, features[0]), 'auto');
  assert.equal(resolveMode({ 'cond.a': 'off' }, features[0]), 'off');
  assert.equal(resolveMode({ 'cond.a': 'garbage' }, features[0]), 'auto');
  assert.equal(resolveMode(undefined, features[1]), 'prompt');
});

test('fillModes maps every feature, including ones added later', () => {
  assert.deepEqual(fillModes(features, { 'cond.b': 'off' }), { 'cond.a': 'auto', 'cond.b': 'off', 'stance.x': 'prompt' });
  const more = [...features, { id: 'cond.c', group: 'conditions', defaultMode: 'auto' }];
  assert.equal(fillModes(more, { 'cond.b': 'off' })['cond.c'], 'auto');
});

test('overridesFromMap keeps only non-default entries and unknown ids', () => {
  const map = { 'cond.a': 'auto', 'cond.b': 'off', 'stance.x': 'prompt', 'ghost.feature': 'off', bad: 'nope' };
  assert.deepEqual(overridesFromMap(map, features), { 'cond.b': 'off', 'ghost.feature': 'off' });
});

test('diffModes reports changed and new features', () => {
  const before = { a: 'auto', b: 'prompt' };
  const after = { a: 'off', b: 'prompt', c: 'auto' };
  assert.deepEqual(diffModes(before, after), [
    { id: 'a', from: 'auto', to: 'off' },
    { id: 'c', from: undefined, to: 'auto' },
  ]);
});

test('topGroup takes the part before the first dot', () => {
  assert.equal(topGroup('talents.agent'), 'talents');
  assert.equal(topGroup('stances'), 'stances');
});

test('groupFeatures orders known groups first, then alphabetically, and sorts members by id', () => {
  const list = [
    { id: 'z.last', group: 'zzz' },
    { id: 'talent.b', group: 'talents.envoy' },
    { id: 'talent.a', group: 'talents.agent' },
    { id: 'stance.b', group: 'stances' },
    { id: 'stance.a', group: 'stances' },
    { id: 'cond.1', group: 'conditions' },
    { id: 'misc', group: 'aaa' },
  ];
  const grouped = groupFeatures(list);
  assert.deepEqual(
    grouped.map((g) => g.group),
    ['conditions', 'stances', 'talents.agent', 'talents.envoy', 'aaa', 'zzz'],
  );
  assert.deepEqual(grouped[1].features.map((f) => f.id), ['stance.a', 'stance.b']);
});
