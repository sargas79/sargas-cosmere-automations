import { test } from 'node:test';
import assert from 'node:assert/strict';
import { floorFor, plainHealFacts, raiseResults, swiftHealFormula } from '../scripts/rules/die-floor.js';
import { raiseDice } from '../scripts/core/die-floor.js';
import { HOOK_ADAPTERS } from '../scripts/core/registry.js';

test('a die below the floor reads as the floor, one above is left alone', () => {
  const results = [{ result: 1 }, { result: 2 }, { result: 5 }];
  assert.equal(raiseResults(results, 3, 8), 2);
  assert.deepEqual(results.map((r) => r.result), [3, 3, 5]);
});

test('the floor never goes above the faces, and dropped dice are not raised', () => {
  assert.equal(floorFor(5, 4), 4);
  assert.equal(floorFor(-2, 6), 0);
  const results = [{ result: 1, active: false }, { result: 1, discarded: true }, { result: 1 }];
  assert.equal(raiseResults(results, 3, 8), 1);
  assert.deepEqual(results.map((r) => r.result), [1, 1, 3]);
});

const fakeRoll = (dice) => ({
  dice,
  _total: 0,
  _evaluateTotal() {
    return this.dice.reduce((sum, d) => sum + d.results.reduce((s, r) => s + r.result, 0), 0);
  },
});

test('raiseDice edits the roll and recomputes the total', () => {
  const roll = fakeRoll([{ faces: 8, results: [{ result: 1 }, { result: 6 }] }, { faces: 6, results: [{ result: 1 }] }]);
  assert.equal(raiseDice(roll, 3), 2);
  assert.equal(roll._total, 3 + 6 + 3);
});

test('raiseDice can be limited to one die size, and does nothing for no floor', () => {
  const roll = fakeRoll([{ faces: 8, results: [{ result: 1 }] }, { faces: 6, results: [{ result: 1 }] }]);
  assert.equal(raiseDice(roll, 3, { faces: 8 }), 1);
  assert.deepEqual([roll.dice[0].results[0].result, roll.dice[1].results[0].result], [3, 1]);
  assert.equal(raiseDice(roll, 0), 0);
  assert.equal(raiseDice(null, 3), 0);
});

test('plain heal facts are read from a die, an operator and a number only', () => {
  assert.deepEqual(plainHealFacts([{ faces: 6, number: 1 }, { operator: '+' }, { number: 2 }]), { number: 1, faces: 6, operator: '+', flat: 2 });
  assert.equal(plainHealFacts([{ faces: 6, number: 1 }, { operator: '+' }]), null);
  assert.equal(plainHealFacts([{ faces: 6, number: 1 }, { operator: '+' }, { faces: 4, number: 1 }]), null);
});

test('Swift Regeneration swaps in the bigger heal only when it is better and the roll is the plain one', () => {
  const plain = { number: 1, faces: 6, operator: '+', flat: 2 };
  assert.equal(swiftHealFormula(plain, { faces: 8, modifier: 4 }), '1d8 + 4');
  assert.equal(swiftHealFormula(plain, { faces: 6, modifier: 1 }), null);
  assert.equal(swiftHealFormula(plain, { faces: null, modifier: 9 }), null);
  assert.equal(swiftHealFormula({ ...plain, number: 2 }, { faces: 8, modifier: 4 }), null);
  assert.equal(swiftHealFormula(null, { faces: 8, modifier: 4 }), null);
});

test('the damage and injury roll hooks find the roller', () => {
  const actor = { documentName: 'Actor', uuid: 'Actor.a' };
  const item = { documentName: 'Item', actor };
  const roll = {};
  assert.equal(HOOK_ADAPTERS.damageRolled.event, 'cosmere-rpg.damageRoll');
  assert.equal(HOOK_ADAPTERS.preDamageRolled.event, 'cosmere-rpg.preDamageRoll');
  assert.equal(HOOK_ADAPTERS.damageRolled.subjects([roll, item, {}])[0].actor, actor);
  assert.equal(HOOK_ADAPTERS.damageRolled.subjects([roll, item, {}])[0].item, item);
  assert.deepEqual(HOOK_ADAPTERS.damageRolled.subjects([roll, { documentName: 'Item' }, {}]), []);
  assert.equal(HOOK_ADAPTERS.preInjuryRoll.event, 'cosmere-rpg.preInjuryTypeRoll');
  assert.equal(HOOK_ADAPTERS.preInjuryRoll.subjects([roll, actor])[0].actor, actor);
  assert.deepEqual(HOOK_ADAPTERS.preInjuryRoll.subjects([roll, null]), []);
});
