import { test } from 'node:test';
import assert from 'node:assert/strict';
import { exhaustedMod, floorAtZero, totalStacks } from '../scripts/rules/condition-rolls.js';
import { combineModifiers } from '../scripts/rules/roll-mods.js';
import { _testing } from '../scripts/core/roll-mods.js';

test('Exhausted [-2] then [-1] is a penalty of 3 on every test', () => {
  const stacks = totalStacks([{ system: { stacks: 3 } }]);
  assert.equal(stacks, 3);
  const combined = combineModifiers([{ featureId: 'condition.exhausted', featureLabel: 'Exhausted', modifier: exhaustedMod(stacks, 'x') }]);
  assert.equal(combined.bonus, -3);
});

test('a status effect without a count counts as one stack, and no stacks means no modifier', () => {
  assert.equal(totalStacks([{ system: {} }]), 1);
  assert.equal(totalStacks([]), 0);
  assert.equal(exhaustedMod(0, 'x'), null);
});

test('a test result never goes below 0', () => {
  assert.equal(floorAtZero(-2), 0);
  assert.equal(floorAtZero(4), 4);
});

test('the post-roll hook floors a negative total of a modified roll and leaves others alone', () => {
  const modified = { _evaluated: true, _total: -2, total: -2, options: { 'sargas-cosmere-automations': { applied: true } } };
  _testing.onRoll(modified);
  assert.equal(modified._total, 0);
  const untouched = { _evaluated: true, _total: -2, total: -2, options: {} };
  _testing.onRoll(untouched);
  assert.equal(untouched._total, -2);
});
