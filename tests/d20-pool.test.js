import { test } from 'node:test';
import assert from 'node:assert/strict';
import { checkEdits, countedIndex, editKey, isEdited, mayReplaceFor, normalizePool, plotMarks, refillsOn, relationOf, setD20Result, setPlotResult, withoutValue } from '../scripts/rules/d20-pool.js';

test('a stored pool keeps only whole numbers from 1 to 20', () => {
  assert.deepEqual(normalizePool([3, '12', 0, 21, 4.7, 'x', null]), [3, 12, 4]);
  assert.deepEqual(normalizePool(undefined), []);
  assert.deepEqual(normalizePool({ 0: 5 }), []);
});

test('spending a number takes out one copy only', () => {
  assert.deepEqual(withoutValue([5, 9, 5], 5), [9, 5]);
  assert.deepEqual(withoutValue([5, 9], 7), [5, 9]);
});

test('refill timings follow the event', () => {
  assert.equal(refillsOn('long-rest', { event: 'rest', restType: 'long' }), true);
  assert.equal(refillsOn('long-rest', { event: 'rest', restType: 'short' }), false);
  assert.equal(refillsOn('short-rest', { event: 'rest', restType: 'long' }), true);
  assert.equal(refillsOn('short-rest', { event: 'rest', restType: 'short' }), true);
  assert.equal(refillsOn('round-start', { event: 'roundStart' }), true);
  assert.equal(refillsOn('round-start', { event: 'turnStart' }), false);
  assert.equal(refillsOn('turn-start', { event: 'turnStart' }), true);
  assert.equal(refillsOn('manual', { event: 'rest', restType: 'long' }), false);
});

test('who may be helped depends on the relation to the owner', () => {
  assert.equal(relationOf({ sameActor: true, allied: true }), 'self');
  assert.equal(relationOf({ sameActor: false, allied: true }), 'ally');
  assert.equal(relationOf({ sameActor: false, allied: false }), 'enemy');
  assert.equal(mayReplaceFor(['ally', 'enemy'], 'enemy'), true);
  assert.equal(mayReplaceFor(['ally', 'enemy'], 'self'), false);
});

test('edit keys are flag-safe and remembered', () => {
  const key = editKey('Actor.abc', 'alter-fortune');
  assert.equal(key, 'alter-fortune-Actor_abc');
  assert.equal(isEdited({ [key]: { to: 4 } }, key), true);
  assert.equal(isEdited(null, key), false);
});

test('the counted d20 result skips dropped and rerolled dice', () => {
  const results = [{ result: 4, active: false, discarded: true }, { result: 15, active: true }];
  assert.equal(countedIndex(results), 1);
  assert.equal(countedIndex([]), null);
  assert.equal(countedIndex([{ result: 2, active: false }]), 0);
  assert.deepEqual(setD20Result(results, 18), { index: 1, from: 15 });
  assert.equal(results[1].result, 18);
  assert.equal(results[0].result, 4);
  assert.equal(setD20Result([], 3), null);
});

test('the plot die takes the marks of its new face', () => {
  assert.deepEqual(plotMarks(1), { failure: true, count: 2 });
  assert.deepEqual(plotMarks(2), { failure: true, count: 4 });
  assert.deepEqual(plotMarks(3), { count: 0 });
  assert.deepEqual(plotMarks(6), { success: true, count: 0 });
  const results = [{ result: 1, active: true, failure: true, count: 2 }];
  assert.deepEqual(setPlotResult(results, 5), { index: 0, from: 1 });
  assert.deepEqual(results[0], { result: 5, active: true, success: true, count: 0 });
});

test('edits must name a die and a face that exists', () => {
  assert.equal(checkEdits([{ die: 'd20', value: 20 }, { die: 'plot', value: 6 }]), null);
  assert.ok(checkEdits([]));
  assert.ok(checkEdits([{ die: 'd20', value: 21 }]));
  assert.ok(checkEdits([{ die: 'plot', value: 7 }]));
  assert.ok(checkEdits([{ die: 'd8', value: 3 }]));
  assert.ok(checkEdits([{ die: 'd20', value: 1.5 }]));
});
