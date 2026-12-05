import { test, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { HARDENED_BONUS, raisedOutcome } from '../scripts/rules/stoneward.js';
import { clearFeatures } from '../scripts/core/feature-store.js';
import { registry } from '../scripts/core/registry.js';
import { tensionParry } from '../scripts/features/surges/tension/tension.js';
import { setupDustbringer, teardownDustbringer } from './helpers/dustbringer.js';
import { uninstallGame } from './helpers/talents.js';

test('a raised Physical defense turns a hit into a miss only when the total falls under it', () => {
  assert.equal(HARDENED_BONUS, 2);
  assert.equal(raisedOutcome(14, 13), 'miss');
  assert.equal(raisedOutcome(15, 13), 'hit');
  assert.equal(raisedOutcome(16, 13), 'hit');
  assert.equal(raisedOutcome(13, 13, 0), 'hit');
});

let dust;

beforeEach(() => {
  clearFeatures();
  ({ dust } = setupDustbringer([tensionParry]));
  dust.items.push({ type: 'talent', name: 'tension-parry', system: { id: 'tension-parry', power: 'tsn' }, effects: [], actor: dust });
});
afterEach(() => {
  clearFeatures();
  teardownDustbringer();
  uninstallGame();
});

test('Tension Parry offers a defense-raising button on Physical attacks, for the character and allies, with Investiture', () => {
  const offers = (extra = {}) => {
    const found = [];
    registry.dispatch('reactionDefense', [{ actor: dust, kind: 'melee', defenseType: 'phy', item: {}, offer: (spec) => found.push(spec), ...extra }]);
    return found;
  };
  const [spec] = offers();
  assert.deepEqual([spec.id, spec.cost, spec.allies, spec.defenseBonus, spec.skill], ['tension-parry', 1, true, 2, undefined]);
  assert.equal(offers({ kind: 'ranged' }).length, 1);
  assert.equal(offers({ defenseType: 'cog' }).length, 0);
  dust.system.resources.inv.value = 0;
  assert.equal(offers().length, 0);
});
