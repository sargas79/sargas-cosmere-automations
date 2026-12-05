import { test, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { HOLD_MARKER, TEAMWORK_MARKER, teamworkApplies } from '../scripts/rules/stoneward.js';
import { clearFeatures } from '../scripts/core/feature-store.js';
import { registry } from '../scripts/core/registry.js';
import { hasMarker } from '../scripts/core/markers.js';
import { cohesiveTeamwork, cohesiveTeamworkAlly, holdFooting, teamworkHandler } from '../scripts/features/radiant/stoneward/cohesive-teamwork.js';
import { setupDustbringer, teardownDustbringer } from './helpers/dustbringer.js';
import { giveStatus } from './helpers/envoy.js';
import { uninstallGame } from './helpers/talents.js';

test('Cohesive Teamwork needs Investiture left, whether the test passed or not', () => {
  assert.equal(teamworkApplies({ investiture: 1, outcome: 'hit' }), true);
  assert.equal(teamworkApplies({ investiture: 3, outcome: 'miss' }), true);
  assert.equal(teamworkApplies({ investiture: 0, outcome: 'hit' }), false);
  assert.equal(teamworkApplies({ investiture: 2, outcome: null }), false);
});

let dust;
let enemy;
let ally;
let prompts;
let answers;

beforeEach(() => {
  clearFeatures();
  ({ dust, enemy, ally, prompts, answers } = setupDustbringer([cohesiveTeamwork, cohesiveTeamworkAlly]));
  dust.items.push({ type: 'talent', name: 'cohesive-teamwork', system: { id: 'cohesive-teamwork' }, effects: [], actor: dust });
});
afterEach(() => {
  clearFeatures();
  teardownDustbringer();
  uninstallGame();
});

const gain = (outcome = 'hit', id = 'm1', target = enemy) => ({ attacker: dust, target, outcome, item: { type: 'action', system: { id: 'gain_advantage' } }, message: { id } });

test('Cohesive Teamwork is offered after Gain Advantage, passed or failed, once per card and target', () => {
  registry.dispatch('testResolved', [gain('hit')]);
  registry.dispatch('testResolved', [gain('hit')]);
  registry.dispatch('testResolved', [gain('miss', 'm2')]);
  registry.dispatch('testResolved', [{ ...gain('hit', 'm3'), item: { system: { id: 'something-else' } } }]);
  const mine = prompts.filter((p) => p.handler === 'talent.cohesive-teamwork.rally');
  assert.equal(mine.length, 2);
  assert.deepEqual(mine[0].data, { targetUuid: 'Actor.enemy' });
});

test('Cohesive Teamwork is not offered without Investiture', () => {
  dust.system.resources.inv.value = 0;
  registry.dispatch('testResolved', [gain('hit')]);
  assert.equal(prompts.filter((p) => p.handler === 'talent.cohesive-teamwork.rally').length, 0);
});

test('the chosen ally gets one advantage against the target, spent by their first test, and the Stoneward is marked', async () => {
  answers.push('Actor.ally');
  const out = await teamworkHandler.apply({ actor: dust, data: { targetUuid: 'Actor.enemy' } });
  assert.deepEqual([out.allyUuid, out.held], ['Actor.ally', true]);
  assert.equal(hasMarker(ally, TEAMWORK_MARKER, enemy), true);
  assert.equal(hasMarker(dust, HOLD_MARKER, dust), true);

  const mods = (actor, targets) => registry.collect('rollMods', actor, { targets, context: 'Skill' }).map((m) => m.modifier.advantage);
  assert.deepEqual(mods(ally, [enemy]), [true]);
  assert.deepEqual(mods(ally, []), []);
  assert.deepEqual(mods(dust, [enemy]), [], 'an unmarked character gets nothing');

  registry.dispatch('testResolved', [{ attacker: ally, target: enemy, outcome: 'miss', item: { system: { id: 'x' } }, message: { id: 'm9' } }]);
  await new Promise((resolve) => setTimeout(resolve, 25));
  assert.equal(hasMarker(ally, TEAMWORK_MARKER, enemy), false);
  assert.deepEqual(mods(ally, [enemy]), []);
});

test('undo clears both markers, and closing the choice still keeps the hold', async () => {
  answers.push('Actor.ally');
  const out = await teamworkHandler.apply({ actor: dust, data: { targetUuid: 'Actor.enemy' } });
  await teamworkHandler.undo({ actor: dust, data: { targetUuid: 'Actor.enemy' }, undoData: out });
  assert.equal(hasMarker(ally, TEAMWORK_MARKER, enemy), false);
  assert.equal(hasMarker(dust, HOLD_MARKER, dust), false);
  answers.push(null);
  const none = await teamworkHandler.apply({ actor: dust, data: { targetUuid: 'Actor.enemy' } });
  assert.deepEqual([none.allyUuid, none.held], [null, true]);
});

test('while the hold lasts, Prone on the Stoneward is lifted once they stand on stone', async () => {
  answers.push('Actor.ally');
  await teamworkHandler.apply({ actor: dust, data: { targetUuid: 'Actor.enemy' } });
  globalThis.foundry.applications.api.DialogV2.confirm = async () => true;
  giveStatus(dust, 'prone');
  assert.equal(await holdFooting(dust), true);
  assert.equal(dust.statuses.has('prone'), false);
});

test('Prone stays without the hold, or when the table says there is no stone', async () => {
  globalThis.foundry.applications.api.DialogV2.confirm = async () => true;
  giveStatus(dust, 'prone');
  assert.equal(await holdFooting(dust), false, 'no hold yet');
  answers.push('Actor.ally');
  await teamworkHandler.apply({ actor: dust, data: { targetUuid: 'Actor.enemy' } });
  globalThis.foundry.applications.api.DialogV2.confirm = async () => false;
  assert.equal(await holdFooting(dust), false);
  assert.equal(dust.statuses.has('prone'), true);
});

test('a Prone that lands is checked through the statusApplied hook', async () => {
  assert.equal(typeof cohesiveTeamwork.hooks.statusApplied, 'function');
  answers.push('Actor.ally');
  await teamworkHandler.apply({ actor: dust, data: { targetUuid: 'Actor.enemy' } });
  let asked = 0;
  dust.documentName = 'Actor';
  globalThis.game.users = { activeGM: globalThis.game.user };
  globalThis.foundry.applications.api.DialogV2.confirm = async () => (asked++, false);
  giveStatus(dust, 'prone');
  registry.dispatch('statusApplied', [dust.effects[0]]);
  await new Promise((resolve) => setTimeout(resolve, 25));
  assert.equal(asked, 1);
});
