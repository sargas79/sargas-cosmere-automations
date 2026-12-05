import { test, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { MODULE_ID } from '../scripts/constants.js';
import { isMindTest } from '../scripts/rules/leader.js';
import { defenseTypeFor } from '../scripts/rules/attack-outcome.js';
import { clearFeatures } from '../scripts/core/feature-store.js';
import { registry } from '../scripts/core/registry.js';
import { hasMarker } from '../scripts/core/markers.js';
import { _testing, commandDieSize, giveCommandDie, heldDice } from '../scripts/core/command-die.js';
import { cutthroatHandler, cutthroatTactics, ployHandler, shrewdCommand, tacticalPloy, tacticalPloyDisadvantage } from '../scripts/features/talents/leader/politico.js';
import { installWorld, worldActor } from './helpers/envoy.js';
import { uninstallGame } from './helpers/talents.js';

test('only cognitive and spiritual attributes make a mind test', () => {
  assert.deepEqual(['int', 'wil', 'awa', 'pre'].map(isMindTest), [true, true, true, true]);
  assert.deepEqual(['str', 'spd', null, undefined].map(isMindTest), [false, false, false, false]);
  assert.equal(defenseTypeFor(undefined, 'tactical-ploy'), 'cog');
});

let leader;
let ally;
let enemy;
let prompts;
let chat;

beforeEach(() => {
  clearFeatures();
  leader = worldActor({ uuid: 'Actor.leader', name: 'Leader', talents: ['shrewd-command', 'cutthroat-tactics', 'tactical-ploy'], system: { resources: { foc: { value: 3, max: { value: 8 } } } } });
  ally = worldActor({ uuid: 'Actor.ally', name: 'Ally' });
  enemy = worldActor({ uuid: 'Actor.enemy', name: 'Enemy', type: 'adversary' });
  installWorld([leader, ally, enemy]);
  globalThis.game.combats = [];
  chat = [];
  globalThis.ChatMessage = { create: async (data) => chat.push(data), getSpeaker: () => ({}) };
  prompts = [];
  registry.setContextBinder((ctx) => {
    ctx.prompt = (options) => prompts.push({ ...options, featureId: ctx.feature.id });
  });
  for (const feature of [shrewdCommand, cutthroatTactics, tacticalPloy, tacticalPloyDisadvantage]) registry.register(feature);
});
afterEach(() => {
  clearFeatures();
  registry.setContextBinder(() => {});
  delete globalThis.ChatMessage;
  uninstallGame();
});

/** A skill card with a plot die showing the given face, for the ally. */
function plotCard(face) {
  const plot = { isPlotDie: true, results: [{ result: face, active: true }] };
  const roll = { terms: [{ faces: 20 }, plot], data: { skill: { id: 'dec' } }, total: 12 };
  return {
    uuid: 'ChatMessage.p1',
    timestamp: Date.now() + 1000,
    rolls: [roll],
    d20Rolls: [roll],
    getFlag: () => undefined,
  };
}

test('Shrewd Command grows the die and lets the Leader add their own on Deception, Insight and Leadership', () => {
  assert.equal(commandDieSize(leader), 6);
  const own = (skill) => _testing.actionsFor({ ...plotCard(3), getFlag: () => undefined }, leader, { data: { skill: { id: skill } } }).some((a) => a.id === 'own');
  assert.deepEqual(['dec', 'ins', 'lea', 'ath', 'inm'].map(own), [true, true, true, false, false]);
});

test('on a card with a plot die the ally gets the raise-the-stakes button next to the die, only for a Cutthroat Leader', async () => {
  await giveCommandDie(leader, ally);
  const ids = (message) => _testing.actionsFor(message, ally, message.d20Rolls[0]).map((a) => a.id);
  assert.deepEqual(ids(plotCard(2)), ['d-Actor_leader', 'd-Actor_leader-stakes']);
  const plain = plotCard(2);
  plain.rolls[0].terms.pop();
  assert.deepEqual(ids(plain), ['d-Actor_leader'], 'no plot die, no raised stakes');
  leader.items = leader.items.filter((item) => item.system.id !== 'cutthroat-tactics');
  assert.deepEqual(ids(plotCard(2)), ['d-Actor_leader']);
});

test('raising the stakes spends the die and tells the Leader whether the plot die showed a complication', async () => {
  await giveCommandDie(leader, ally);
  const hooks = [];
  globalThis.Hooks = { on() {}, callAll: (...args) => hooks.push(args) };
  const message = plotCard(1);
  const stakes = (m) => _testing.actionsFor(m, ally, m.d20Rolls[0]).find((a) => a.id.endsWith('-stakes'));
  const written = [];
  globalThis.fromUuid = async (uuid) => (uuid === 'ChatMessage.p1' ? { ...message, documentName: 'ChatMessage', canUserModify: () => true, setFlag: async (...a) => written.push(a) } : uuid === 'Actor.ally' ? ally : uuid === 'Actor.leader' ? leader : null);
  await stakes(message).run();
  assert.deepEqual(heldDice(ally), []);
  assert.deepEqual(written[0].slice(0, 2), ['sargas-cosmere-automations', 'commandDie.d-Actor_leader'], 'the card remembers the die was set aside');
  const [, payload] = hooks.find(([name]) => name.endsWith('commandDieDeclined'));
  assert.equal(payload.complication, true);
  assert.equal(payload.actor, leader);

  await giveCommandDie(leader, ally);
  hooks.length = 0;
  const blank = plotCard(4);
  await stakes(blank).run();
  assert.equal(hooks[0][1].complication, false);
});

test('Cutthroat Tactics offers 1 focus only when the plot die showed a complication', async () => {
  registry.dispatch('commandDieDeclined', [{ actor: leader, ally, message: {}, complication: false }]);
  assert.equal(prompts.length, 0);
  registry.dispatch('commandDieDeclined', [{ actor: leader, ally, message: {}, complication: true }]);
  assert.equal(prompts.length, 1);
  const out = await cutthroatHandler.apply({ actor: leader });
  assert.equal(out.gained, 1);
  assert.equal(leader.system.resources.foc.value, 4);
});

const ploy = (outcome, id, itemId = 'tactical-ploy') => ({ attacker: leader, target: enemy, outcome, item: { system: { id: itemId } }, message: { id } });

test('a hit with Tactical Ploy offers the marker once per card; a miss or another action does not', () => {
  registry.dispatch('attackResolved', [ploy('miss', 't1')]);
  registry.dispatch('attackResolved', [ploy('hit', 't2', 'strike')]);
  assert.equal(prompts.length, 0);
  registry.dispatch('attackResolved', [ploy('hit', 't3')]);
  registry.dispatch('attackResolved', [ploy('hit', 't3')]);
  assert.equal(prompts.length, 1);
  assert.deepEqual(prompts[0].data, { targetUuid: 'Actor.enemy' });
});

test('the marked target tests a mind check at a disadvantage once, and the roll spends the marker', async () => {
  const out = await ployHandler.apply({ actor: leader, data: { targetUuid: 'Actor.enemy' } });
  assert.equal(hasMarker(enemy, 'ployed-by', leader), true);
  assert.equal(chat.length, 1, 'the lost reaction is a chat note');
  const mods = (actor, attributeId) => registry.collect('rollMods', actor, { attributeId }).map((m) => m.modifier);
  assert.deepEqual(mods(enemy, 'wil').map((m) => m.disadvantage), [true]);
  assert.deepEqual(mods(enemy, 'pre').map((m) => m.disadvantage), [true]);
  assert.deepEqual(mods(enemy, 'str'), []);
  assert.deepEqual(mods(ally, 'wil'), []);
  registry.dispatch('skillRolled', [{ options: { [MODULE_ID]: { notes: [{ featureId: 'leader.tactical-ploy-disadvantage' }] } } }, enemy, {}]);
  await new Promise((resolve) => setTimeout(resolve, 0));
  assert.equal(hasMarker(enemy, 'ployed-by', leader), false, 'one test only');
  await ployHandler.apply({ actor: leader, data: { targetUuid: 'Actor.enemy' } });
  registry.dispatch('skillRolled', [{ options: {} }, enemy, {}]);
  await new Promise((resolve) => setTimeout(resolve, 0));
  assert.equal(hasMarker(enemy, 'ployed-by', leader), true, 'a roll without the note keeps it');
  await ployHandler.undo({ actor: leader, data: { targetUuid: 'Actor.enemy' }, undoData: out });
  assert.equal(hasMarker(enemy, 'ployed-by', leader), false);
});
