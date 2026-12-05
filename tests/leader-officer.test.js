import { test, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { assaultAllies } from '../scripts/rules/leader.js';
import { defenseTypeFor } from '../scripts/rules/attack-outcome.js';
import { clearFeatures } from '../scripts/core/feature-store.js';
import { registry } from '../scripts/core/registry.js';
import { commandDieSize } from '../scripts/core/command-die.js';
import { MODULE_HOOKS } from '../scripts/constants.js';
import { decisiveCommand, decisiveHandler } from '../scripts/features/talents/leader/decisive-command.js';
import { demonstrativeCommand } from '../scripts/features/talents/leader/champion.js';
import { assaultHandler, authority, confidentCommand, marchHandler, relentlessMarch, synchronizedAssault } from '../scripts/features/talents/leader/officer.js';
import { installWorld, worldActor } from './helpers/envoy.js';
import { uninstallGame } from './helpers/talents.js';

test('Synchronized Assault names up to the Leadership ranks after a success, one after a failure, and Authority doubles both', () => {
  assert.equal(assaultAllies({ success: true, leadershipRanks: 3, factor: 1 }), 3);
  assert.equal(assaultAllies({ success: true, leadershipRanks: 3, factor: 2 }), 6);
  assert.equal(assaultAllies({ success: false, leadershipRanks: 3, factor: 1 }), 1);
  assert.equal(assaultAllies({ success: false, leadershipRanks: 3, factor: 2 }), 2);
  assert.equal(assaultAllies({ success: true, leadershipRanks: 0, factor: 1 }), 1);
  assert.equal(defenseTypeFor(undefined, 'synchronized-assault'), 'cog');
});

const token = (x, disposition = 1) => ({ center: { x, y: 0 }, document: { disposition } });

let leader;
let ally;
let friend;
let enemy;
let prompts;
let env;
let chat;

beforeEach(() => {
  clearFeatures();
  leader = worldActor({ uuid: 'Actor.leader', name: 'Leader', talents: ['decisive-command', 'authority', 'confident-command', 'demonstrative-command', 'relentless-march', 'synchronized-assault'], tokens: [token(0)], system: { skills: { lea: { rank: 3 } }, resources: { foc: { value: 4, max: { value: 8 } } } } });
  ally = worldActor({ uuid: 'Actor.ally', name: 'Ally', tokens: [token(30)] });
  friend = worldActor({ uuid: 'Actor.friend', name: 'Friend', tokens: [token(35)] });
  enemy = worldActor({ uuid: 'Actor.enemy', name: 'Enemy', type: 'adversary', tokens: [token(5, -1)] });
  env = installWorld([leader, ally, friend, enemy]);
  globalThis.game.combats = [];
  globalThis.canvas = { scene: { tokens: [{ actor: leader }, { actor: ally }, { actor: friend }, { actor: enemy }] }, grid: { measurePath: ([a, b]) => ({ distance: Math.abs(a.x - b.x) }) } };
  chat = [];
  globalThis.ChatMessage = { create: async (data) => chat.push(data), getSpeaker: () => ({}) };
  prompts = [];
  registry.setContextBinder((ctx) => {
    ctx.prompt = (options) => prompts.push({ ...options, featureId: ctx.feature.id });
  });
  for (const feature of [decisiveCommand, authority, confidentCommand, demonstrativeCommand, relentlessMarch, synchronizedAssault]) registry.register(feature);
});
afterEach(() => {
  clearFeatures();
  registry.setContextBinder(() => {});
  delete globalThis.canvas;
  delete globalThis.ChatMessage;
  uninstallGame();
});

test('Confident and Demonstrative Command each grow the die one size', () => {
  assert.equal(commandDieSize(leader), 8);
});

test('Authority lets Decisive Command reach allies 30 and 35 feet away, two at a time', () => {
  globalThis.game.user.targets = new Set([{ actor: ally }, { actor: friend }]);
  registry.dispatch('useItem', [{ actor: leader, system: { id: 'decisive-command' } }, {}]);
  assert.deepEqual(prompts[0].data.targetUuids, ['Actor.ally', 'Actor.friend']);
  leader.items = leader.items.filter((item) => item.system.id !== 'authority');
  prompts.length = 0;
  registry.dispatch('useItem', [{ actor: leader, system: { id: 'decisive-command' } }, {}]);
  assert.deepEqual(prompts[0].data.targetUuids, [], 'without Authority neither is within 20 feet');
});

test('giving a die raises the Relentless March offer for the allies who got it', async () => {
  await decisiveHandler.apply({ actor: leader, data: { targetUuids: ['Actor.ally'], cost: 0, source: 'use' } });
  const hook = env.hooks.find(([name]) => name === MODULE_HOOKS.commandGiven);
  registry.dispatch('commandGiven', [hook[1]]);
  const card = prompts.find((p) => p.handler === 'talent.relentless-march.rally');
  assert.deepEqual(card.data, { targetUuids: ['Actor.ally'] });
});

test('Relentless March adds 10 feet of walking movement to each ally, with a chat note, and Undo removes it', async () => {
  const out = await marchHandler.apply({ actor: leader, data: { targetUuids: ['Actor.ally', 'Actor.friend'] } });
  assert.equal(out.effects.length, 2);
  const effect = ally.effects.find(() => true);
  assert.deepEqual(effect.changes.map((c) => [c.key, c.value]), [['system.movement.walk.rate.bonus', '10']]);
  assert.equal(chat.length, 1);
  await marchHandler.undo({ undoData: out });
  assert.equal(ally.effects.length, 0);
  assert.equal(friend.effects.length, 0);
});

const assault = (outcome, id) => ({ attacker: leader, target: enemy, outcome, item: { system: { id: 'synchronized-assault' } }, message: { id } });

test('Synchronized Assault offers the naming after a hit or a miss, once per card, and not for other actions', () => {
  registry.dispatch('attackResolved', [assault('hit', 's1')]);
  registry.dispatch('attackResolved', [assault('hit', 's1')]);
  registry.dispatch('attackResolved', [assault('miss', 's2')]);
  registry.dispatch('attackResolved', [assault('graze', 's3')]);
  registry.dispatch('attackResolved', [{ ...assault('hit', 's4'), item: { system: { id: 'strike' } } }]);
  assert.deepEqual(prompts.map((p) => p.data.outcome), ['hit', 'miss']);
  assert.equal(prompts[0].data.targetName, 'Enemy');
});

test('Applying Synchronized Assault posts a note naming the picked allies', async () => {
  globalThis.foundry = { applications: { api: { DialogV2: { prompt: async () => ['Actor.ally', 'Actor.friend'] } } } };
  await assaultHandler.apply({ actor: leader, data: { outcome: 'hit', targetName: 'Enemy' } });
  assert.equal(chat.length, 1);
  assert.match(chat[0].content, /Ally, Friend/);
  globalThis.foundry = { applications: { api: { DialogV2: { prompt: async () => [] } } } };
  await assert.rejects(() => assaultHandler.apply({ actor: leader, data: { outcome: 'hit', targetName: 'Enemy' } }), /NoneChosen/);
});
