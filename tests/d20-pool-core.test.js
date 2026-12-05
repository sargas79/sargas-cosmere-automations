import { test, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { _testing, isImmuneToRerolls, poolValues, registerD20Pool, registerRerollImmunity } from '../scripts/core/d20-pool.js';
import { fakeActor, installGame, uninstallGame } from './helpers/talents.js';

beforeEach(() => {
  _testing.pools.clear();
  _testing.immunityProviders.length = 0;
});
afterEach(() => uninstallGame());

test('a pool needs a clean id and a known refill timing, and an id is used once', () => {
  const spec = { id: 'alter-fortune', featureId: 'talent.alter-fortune', label: 'x', size: () => 2, refill: 'long-rest', who: ['ally'] };
  assert.throws(() => registerD20Pool({ ...spec, id: 'bad id' }));
  assert.throws(() => registerD20Pool({ ...spec, refill: 'sometimes' }));
  registerD20Pool(spec);
  assert.throws(() => registerD20Pool(spec));
});

test('the pool numbers come from the actor flag', () => {
  const actor = fakeActor({ flags: { d20Pools: { 'alter-fortune': [3, 17, 99] } } });
  assert.deepEqual(poolValues(actor, 'alter-fortune'), [3, 17]);
  assert.deepEqual(poolValues(actor, 'other'), []);
});

test('only an enemy is refused by a provider, and a failing provider refuses nothing', () => {
  installGame();
  const roller = fakeActor({ uuid: 'Actor.roller' });
  roller.type = 'npc';
  const foe = fakeActor({ uuid: 'Actor.foe' });
  foe.type = 'npc';
  const buddy = fakeActor({ uuid: 'Actor.buddy' });
  buddy.type = 'npc';
  roller.getActiveTokens = () => [{ document: { disposition: 1 } }];
  buddy.getActiveTokens = () => [{ document: { disposition: 1 } }];
  foe.getActiveTokens = () => [{ document: { disposition: -1 } }];
  registerRerollImmunity(() => {
    throw new Error('broken');
  });
  assert.equal(isImmuneToRerolls(roller, foe), false);
  registerRerollImmunity(() => true);
  assert.equal(isImmuneToRerolls(roller, foe), true);
  assert.equal(isImmuneToRerolls(roller, buddy), false);
  assert.equal(isImmuneToRerolls(roller, roller), false);
});
