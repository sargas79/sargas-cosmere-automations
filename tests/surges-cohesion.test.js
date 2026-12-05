import { test, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { defenseTypeFor } from '../scripts/rules/attack-outcome.js';
import { clearFeatures } from '../scripts/core/feature-store.js';
import { registry } from '../scripts/core/registry.js';
import { sinkhole, sinkholeHandler } from '../scripts/features/surges/cohesion/cohesion.js';
import { card, setupDustbringer, teardownDustbringer } from './helpers/dustbringer.js';
import { giveStatus } from './helpers/envoy.js';
import { uninstallGame } from './helpers/talents.js';

test('Sinkhole tests the Cognitive defense', () => {
  assert.equal(defenseTypeFor(undefined, 'sinkhole'), 'cog');
});

let dust;
let enemy;
let ally;
let prompts;

beforeEach(() => {
  clearFeatures();
  ({ dust, enemy, ally, prompts } = setupDustbringer([sinkhole]));
  dust.items.push({ type: 'talent', name: 'sinkhole', system: { id: 'sinkhole', power: 'chs' }, effects: [], actor: dust });
});
afterEach(() => {
  clearFeatures();
  teardownDustbringer();
  uninstallGame();
});

test('Sinkhole offers Immobilized per target hit, and undo frees them', async () => {
  const asTest = (outcome, id, target = enemy) => ({ attacker: dust, target, outcome, item: { type: 'action', system: { id: 'sinkhole', power: 'chs' } }, message: card(id, '') });
  registry.dispatch('testResolved', [asTest('hit', 's1')]);
  registry.dispatch('testResolved', [asTest('hit', 's1')]);
  registry.dispatch('testResolved', [asTest('hit', 's1', ally)]);
  registry.dispatch('testResolved', [asTest('miss', 's2')]);
  const mine = prompts.filter((p) => p.featureId === 'talent.chs.sinkhole');
  assert.deepEqual(mine.map((p) => p.data.targetUuid), ['Actor.enemy', 'Actor.ally']);
  const out = await sinkholeHandler.apply({ data: { targetUuid: 'Actor.enemy' } });
  assert.deepEqual(out.added, ['immobilized']);
  assert.equal(enemy.statuses.has('immobilized'), true);
  giveStatus(enemy, 'immobilized'); // the world stand-in has no effect for a plain toggle, so give undo one to remove
  await sinkholeHandler.undo({ undoData: out });
  assert.equal(enemy.statuses.has('immobilized'), false);
});
