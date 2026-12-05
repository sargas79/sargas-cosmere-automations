import { test, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { hasMarker } from '../scripts/core/markers.js';
import { DUST_STORM, addHandler, cloudOwnersAgainst, dustStormTarget, searingDustStorm, startHandler } from '../scripts/features/radiant/dustbringer/searing-dust-storm.js';
import { clearFeatures } from '../scripts/core/feature-store.js';
import { registry } from '../scripts/core/registry.js';
import { card, editableCard, resolved, setupDustbringer, teardownDustbringer } from './helpers/dustbringer.js';
import { uninstallGame } from './helpers/talents.js';


let dust;
let enemy;
let ally;
let prompts;
let answers;

beforeEach(() => {
  clearFeatures();
  ({ dust, enemy, ally, answers, prompts } = setupDustbringer([searingDustStorm, dustStormTarget]));
});
afterEach(() => {
  clearFeatures();
  teardownDustbringer();
  uninstallGame();
});

/* --- Searing Dust Storm --- */

test('Searing Dust Storm spends the Investiture asked and marks the Dustbringer for that many rounds', async () => {
  answers.push(2);
  const out = await startHandler.apply({ actor: dust });
  assert.equal(out.rounds, 2);
  assert.equal(dust.system.resources.inv.value, 3);
  assert.equal(hasMarker(dust, DUST_STORM, dust), true);
  await startHandler.undo({ actor: dust, undoData: out });
  assert.equal(hasMarker(dust, DUST_STORM, dust), false);
  assert.equal(dust.system.resources.inv.value, 5);
});

test('Searing Dust Storm needs Investiture and a number', async () => {
  answers.push(null);
  await assert.rejects(() => startHandler.apply({ actor: dust }), /Cancelled/);
  assert.equal(dust.system.resources.inv.value, 5);
  dust.system.resources.inv.value = 0;
  await assert.rejects(() => startHandler.apply({ actor: dust }), /NoInvestiture/);
});

test('a hit on an enemy offers the Discipline ranks only while the cloud is up, once per round', async () => {
  const hit = () => registry.dispatch('attackResolvedAsTarget', [resolved(ally, enemy, 'hit', 'strike', card('m1', '1d6'))]);
  hit();
  assert.equal(prompts.length, 0, 'no cloud yet');
  answers.push(1);
  await startHandler.apply({ actor: dust });
  assert.deepEqual(cloudOwnersAgainst(enemy), [dust]);
  assert.deepEqual(cloudOwnersAgainst(ally), [], 'allies are not hurt');
  registry.dispatch('attackResolvedAsTarget', [resolved(ally, enemy, 'graze', 'strike', card('m2', '1d6'))]);
  assert.equal(prompts.length, 0, 'hits only');
  hit();
  assert.equal(prompts.length, 1);
  assert.deepEqual(prompts[0].data, { messageUuid: 'ChatMessage.m1', amount: 3 });
  hit();
  assert.equal(prompts.length, 1, 'once per card');
});

test('the cloud bonus is added once per round for a target', async () => {
  const { message, roll } = editableCard('m3', '1d6');
  const first = await addHandler.apply({ actor: enemy, data: { messageUuid: 'ChatMessage.m3', amount: 3 } });
  assert.deepEqual(first, { spent: true });
  assert.equal(roll.total, 10);
  const other = editableCard('m4', '1d6');
  const second = await addHandler.apply({ actor: enemy, data: { messageUuid: 'ChatMessage.m4', amount: 3 } });
  assert.deepEqual(second, {}, 'the second damage of the round only informs');
  assert.equal(other.roll.total, 7);
  await addHandler.undo({ actor: enemy, undoData: first });
  const third = await addHandler.apply({ actor: enemy, data: { messageUuid: 'ChatMessage.m4', amount: 3 } });
  assert.deepEqual(third, { spent: true }, 'undo gives the use back');
  assert.equal(message.getFlag('x', 'riders.searing-dust-storm').amount, 3);
});

