import { test, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { DIVISION_BASE_DICE, erodingLimit, isDivisionAction, isDivisionItem } from '../scripts/rules/dustbringer.js';
import { TALENT_DEFENSES, defenseTypeFor } from '../scripts/rules/attack-outcome.js';
import { bodilyDecay, bodilyDecayHandler, devastatingDivision, devastatingHandler, erodibleEffects, erodingEscape, erodingHandler, ignitingDivision, ignitingHandler } from '../scripts/features/surges/division/division.js';
import { giveStatus } from './helpers/envoy.js';
import { clearFeatures } from '../scripts/core/feature-store.js';
import { registry } from '../scripts/core/registry.js';
import { card, editableCard, resolved, setupDustbringer, teardownDustbringer } from './helpers/dustbringer.js';
import { uninstallGame } from './helpers/talents.js';

test('Division items are told by id, and its talents by their power', () => {
  assert.equal(isDivisionAction({ id: 'division-attack' }), true);
  assert.equal(isDivisionAction({ id: 'division' }), true);
  assert.equal(isDivisionAction({ id: 'igniting-division', power: 'dvs' }), false);
  assert.equal(isDivisionItem({ id: 'igniting-division', power: 'dvs' }), true);
  assert.equal(isDivisionItem({ id: 'strike' }), false);
  assert.equal(DIVISION_BASE_DICE, 3);
});


test('the Division attack tests Spiritual defense', () => {
  assert.equal(TALENT_DEFENSES.division, 'spi');
  assert.equal(defenseTypeFor(undefined, 'division-attack'), 'spi');
  assert.equal(defenseTypeFor(undefined, 'strike'), 'phy');
});


test('Eroding Escape ends at most one effect per Investiture', () => {
  assert.equal(erodingLimit(3, 5), 3);
  assert.equal(erodingLimit(5, 2), 2);
  assert.equal(erodingLimit(0, 2), 0);
});

let dust;
let enemy;
let ally;
let prompts;
let answers;
let notes;

beforeEach(() => {
  clearFeatures();
  ({ dust, enemy, ally, notes, answers, prompts } = setupDustbringer([bodilyDecay, devastatingDivision, erodingEscape, ignitingDivision]));
});
afterEach(() => {
  clearFeatures();
  teardownDustbringer();
  uninstallGame();
});

test('Bodily Decay offers an injury roll on a Division hit, per target', async () => {
  const decay = () => prompts.filter((p) => p.featureId === 'talent.dvs.bodily-decay');
  registry.dispatch('attackResolved', [resolved(dust, enemy, 'hit', 'division-attack', card('d1', '3d4'), 'dvs')]);
  assert.equal(decay().length, 1);
  registry.dispatch('attackResolved', [resolved(dust, enemy, 'hit', 'division-attack', card('d2', '3d4'), 'dvs')]);
  assert.equal(decay().length, 2);
  registry.dispatch('attackResolved', [resolved(dust, enemy, 'miss', 'division-attack', card('d3', '3d4'), 'dvs')]);
  registry.dispatch('attackResolved', [resolved(dust, enemy, 'hit', 'strike', card('d4', '3d4'))]);
  assert.equal(decay().length, 2);
  await bodilyDecayHandler.apply({ data: { targetUuid: 'Actor.enemy' } });
  assert.deepEqual(notes, ['injury']);
});

test('Devastating Division fires for the Division action and its talents, not for other attacks', () => {
  const dev = () => prompts.filter((p) => p.featureId === 'talent.dvs.devastating-division');
  registry.dispatch('attackResolved', [resolved(dust, enemy, 'hit', 'division-attack', card('e1', '3d4 + 4'), 'dvs')]);
  assert.equal(dev().length, 1);
  assert.equal(dev()[0].data.baseCount, 3);
  registry.dispatch('attackResolved', [resolved(dust, enemy, 'hit', 'gout-of-flame', card('e2', '4d6'), 'dvs')]);
  assert.equal(dev().length, 2);
  assert.equal(dev()[1].data.baseCount, null);
  registry.dispatch('attackResolved', [resolved(dust, enemy, 'hit', 'strike', card('e3', '1d6'))]);
  registry.dispatch('attackResolved', [resolved(dust, enemy, 'graze', 'division-attack', card('e4', '3d4'), 'dvs')]);
  assert.equal(dev().length, 2);
});

test('Devastating Division adds one more die of the damage die\'s size', async () => {
  const { message } = editableCard('e6', '3d4 + 4');
  await devastatingHandler.apply({ data: { messageUuid: 'ChatMessage.e6', baseCount: 3 } });
  assert.deepEqual(message.getFlag('x', 'riders.devastating-division'), { label: 'SARGAS_CA.Talents.DevastatingDivision.Label', dice: '1d4' });
});

test('Devastating Division leaves a card alone whose formula already has the extra die', async () => {
  globalThis.fromUuid = async () => card('e5', '4d4 + 2');
  assert.deepEqual(await devastatingHandler.apply({ data: { messageUuid: 'ChatMessage.e5', baseCount: 3 } }), {});
});

test('Eroding Escape lists Restrained and Immobilized effects and ends one per Investiture', async () => {
  giveStatus(ally, 'restrained');
  giveStatus(ally, 'immobilized');
  giveStatus(ally, 'prone');
  assert.equal(erodibleEffects(ally).length, 2);
  globalThis.game.user.targets = new Set([{ actor: ally }]);
  answers.push([erodibleEffects(ally)[0].uuid]);
  const out = await erodingHandler.apply({ actor: dust });
  assert.equal(out.freed, 1);
  assert.equal(dust.system.resources.inv.value, 4);
  assert.equal(ally.statuses.has('restrained'), false);
  assert.equal(ally.statuses.has('immobilized'), true);
  assert.equal(ally.statuses.has('prone'), true);
});

test('Eroding Escape needs something to end, and Investiture', async () => {
  await assert.rejects(() => erodingHandler.apply({ actor: dust }), /Nothing/);
  giveStatus(dust, 'restrained');
  dust.system.resources.inv.value = 0;
  await assert.rejects(() => erodingHandler.apply({ actor: dust }), /NoInvestiture/);
});

test('Igniting Division offers to burn the target after a Division hit or graze, when there is Investiture', () => {
  const ignite = () => prompts.filter((p) => p.featureId === 'talent.dvs.igniting-division');
  registry.dispatch('attackResolved', [resolved(dust, enemy, 'hit', 'division-attack', card('i1', '3d4'), 'dvs')]);
  assert.equal(ignite().length, 1);
  assert.match(ignite()[0].summary, /"amount":4/, 'the Division modifier');
  registry.dispatch('attackResolved', [resolved(dust, enemy, 'miss', 'division-attack', card('i2', '3d4'), 'dvs')]);
  assert.equal(ignite().length, 1);
  dust.system.resources.inv.value = 0;
  registry.dispatch('attackResolved', [resolved(dust, enemy, 'hit', 'division-attack', card('i3', '3d4'), 'dvs')]);
  assert.equal(ignite().length, 1, 'no Investiture');
});

test('Igniting Division spends Investiture and puts energy damage on the target for those rounds', async () => {
  answers.push(2);
  const out = await ignitingHandler.apply({ actor: dust, data: { targetUuid: 'Actor.enemy' } });
  assert.equal(out.rounds, 2);
  assert.equal(dust.system.resources.inv.value, 3);
  const data = enemy.effects[0].flags['sargas-cosmere-automations'].effect.data;
  assert.equal(data.formula, '4');
  assert.equal(data.damageType, 'energy');
  assert.equal(enemy.statuses.has('afflicted'), true);
  await ignitingHandler.undo({ actor: dust, data: { targetUuid: 'Actor.enemy' }, undoData: out });
  assert.equal(enemy.statuses.has('afflicted'), false);
  assert.equal(dust.system.resources.inv.value, 5);
});

test('Igniting Division with no number asked leaves everything alone', async () => {
  answers.push(null);
  await assert.rejects(() => ignitingHandler.apply({ actor: dust, data: { targetUuid: 'Actor.enemy' } }), /Cancelled/);
  assert.equal(dust.system.resources.inv.value, 5);
  assert.equal(enemy.effects.length, 0);
});
