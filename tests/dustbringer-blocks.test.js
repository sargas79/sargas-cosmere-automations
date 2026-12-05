import { test, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { extraDieOf } from '../scripts/rules/damage-riders.js';
import { ongoingFormula } from '../scripts/rules/ongoing-damage.js';
import { applyOngoingDamage } from '../scripts/core/ongoing-damage.js';
import { roundsExpiry } from '../scripts/core/timing.js';
import { installWorld, worldActor } from './helpers/envoy.js';
import { uninstallGame } from './helpers/talents.js';

test('one more die of the same size as the formula\'s first dice term', () => {
  assert.equal(extraDieOf('3d4 + 2'), '1d4');
  assert.equal(extraDieOf('2D8+@mod'), '1d8');
  assert.equal(extraDieOf('d6'), '1d6');
  assert.equal(extraDieOf('12'), null);
  assert.equal(extraDieOf(''), null);
  assert.equal(extraDieOf(null), null);
  assert.equal(extraDieOf('1d7'), null, 'not a size the rider accepts');
});

test('a formula with more dice than the base already has the extra one', () => {
  assert.equal(extraDieOf('3d4 + 1', { baseCount: 3 }), '1d4');
  assert.equal(extraDieOf('4d4 + 1', { baseCount: 3 }), null);
});

test('ongoing damage needs a whole amount of at least 1', () => {
  assert.equal(ongoingFormula(3), '3');
  assert.equal(ongoingFormula('4'), '4');
  assert.equal(ongoingFormula(0), null);
  assert.equal(ongoingFormula(1.5), null);
  assert.equal(ongoingFormula('x'), null);
});

let target;

beforeEach(() => {
  target = worldActor({ uuid: 'Actor.target', name: 'Target' });
  const env = installWorld([target]);
  globalThis.CONFIG.statusEffects.push({ id: 'afflicted', name: 'afflicted', img: '' });
  globalThis.game.combats = [{ started: true, round: 2, combatants: [{ actor: target }], getFlag: () => undefined }];
  globalThis.game.combat = globalThis.game.combats[0];
  return env;
});
afterEach(() => uninstallGame());

test('ongoing damage becomes an Afflicted instance with a flat formula and the damage type', async () => {
  const result = await applyOngoingDamage(target, { amount: 3, type: 'energy', rounds: 2 });
  assert.equal(result.ok, true);
  assert.equal(target.statuses.has('afflicted'), true);
  const data = target.effects[0].flags['sargas-cosmere-automations'].effect.data;
  assert.equal(data.formula, '3');
  assert.equal(data.damageType, 'energy');
  assert.equal(data.rounds, 2);
});

test('ongoing damage refuses an unusable amount', async () => {
  assert.deepEqual(await applyOngoingDamage(target, { amount: 0 }), { ok: false, error: 'BadFormula' });
  assert.equal(target.effects.length, 0);
});

test('an expiry some rounds ahead exists only in a started combat the actor fights in', () => {
  const expiry = roundsExpiry(target, 3);
  assert.equal(expiry?.kind, 'phase');
  assert.equal(expiry.round >= 3, true);
  assert.equal(roundsExpiry(worldActor({ uuid: 'Actor.other' }), 3), null);
});
