import { test } from 'node:test';
import assert from 'node:assert/strict';
import { disorientedMod, isReaction } from '../scripts/rules/condition-rolls.js';

test('Disoriented gives disadvantage on Perception only', () => {
  assert.deepEqual(disorientedMod({ skillId: 'prc' }, 'x'), { disadvantage: true, label: 'x' });
  assert.equal(disorientedMod({ skillId: 'ath' }, 'x'), null);
  assert.equal(disorientedMod({ skillId: null }, 'x'), null);
});

test('reactions are recognised by their cost type', () => {
  assert.ok(isReaction({ system: { activation: { cost: { type: 'rea' } } } }));
  assert.ok(!isReaction({ system: { activation: { cost: { type: 'act' } } } }));
  assert.ok(!isReaction({}));
});
