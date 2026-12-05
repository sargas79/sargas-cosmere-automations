import { test, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { devastatingBlowDice } from '../scripts/rules/warrior.js';
import { reducedLoss } from '../scripts/rules/focus.js';
import { clearFeatures } from '../scripts/core/feature-store.js';
import { registry } from '../scripts/core/registry.js';
import { startBrace } from '../scripts/core/brace.js';
import { loseFocus } from '../scripts/core/focus.js';
import { addDevastatingBlow, defensivePosition, devastatingBlow, formationDrills, formationDrillsAlly, refuseSurprise, wary } from '../scripts/features/talents/warrior/soldier.js';
import { giveStatus, installWorld, worldActor } from './helpers/envoy.js';
import { uninstallGame } from './helpers/talents.js';

test('Devastating Blow adds 2d8, then one die per tier from tier 3', () => {
  assert.deepEqual([1, 2, 3, 4, 5, 8].map(devastatingBlowDice), ['2d8', '2d8', '3d8', '4d8', '5d8', '5d8']);
});

test('a reduced focus loss is at least 1 when anything is lost', () => {
  assert.equal(reducedLoss(5, 2), 3);
  assert.equal(reducedLoss(2, 3), 1);
  assert.equal(reducedLoss(0, 3), 0);
  assert.equal(reducedLoss(4, 0), 4);
  assert.equal(reducedLoss(4, -2), 4);
});

const token = (x, disposition = 1) => ({ center: { x, y: 0 }, document: { disposition } });

let kal;
let ally;
let loner;
let enemy;
let prompts;

beforeEach(() => {
  clearFeatures();
  kal = worldActor({ uuid: 'Actor.kal', name: 'Kal', talents: ['defensive-position', 'formation-drills', 'devastating-blow', 'wary'], tokens: [token(0)], system: { tier: 2, skills: { dis: { rank: 2 } }, resources: { foc: { value: 5, max: { value: 8 } }, hea: { value: 10 } } } });
  ally = worldActor({ uuid: 'Actor.ally', name: 'Ally', tokens: [token(10)] });
  loner = worldActor({ uuid: 'Actor.loner', name: 'Loner', tokens: [token(30)] });
  enemy = worldActor({ uuid: 'Actor.enemy', name: 'Enemy', type: 'adversary', tokens: [token(5, -1)] });
  installWorld([kal, ally, loner, enemy]);
  const combat = { started: true, round: 1, combatants: [kal, ally, loner].map((actor, i) => ({ id: `c${i}`, actor })), getFlag: () => undefined };
  globalThis.game.combats = [combat];
  globalThis.canvas = { scene: { tokens: [{ actor: kal }, { actor: ally }, { actor: loner }, { actor: enemy }] }, grid: { measurePath: ([a, b]) => ({ distance: Math.abs(a.x - b.x) }) } };
  globalThis.ChatMessage = { create: async () => {}, getSpeaker: () => ({}) };
  prompts = [];
  registry.setContextBinder((ctx) => {
    ctx.prompt = (options) => prompts.push({ ...options, featureId: ctx.feature.id });
  });
  for (const feature of [defensivePosition, formationDrills, formationDrillsAlly, devastatingBlow, wary]) registry.register(feature);
});
afterEach(() => {
  clearFeatures();
  registry.setContextBinder(() => {});
  delete globalThis.canvas;
  delete globalThis.ChatMessage;
  uninstallGame();
});

const against = (actor, extra = {}) => registry.collect('targetRollMods', actor, { isAttack: true, attacker: enemy, target: actor, ...extra }).map((m) => m.modifier);

test('Defensive Position gives two disadvantages to attacks against a Bracing character only', async () => {
  assert.deepEqual(against(kal), [], 'not Bracing');
  await startBrace(kal);
  assert.deepEqual(against(kal).map((m) => m.disadvantage), [2]);
  assert.deepEqual(against(kal, { isAttack: false }), [], 'attacks only');
});

test('Formation Drills passes the benefit to a Bracing ally within 10 feet, and not further or without Brace', async () => {
  assert.deepEqual(against(ally), []);
  await startBrace(ally);
  assert.deepEqual(against(ally).map((m) => m.disadvantage), [2]);
  await startBrace(loner);
  assert.deepEqual(against(loner), [], '30 feet away');
  loner.getActiveTokens = () => [token(8)];
  assert.deepEqual(against(loner).map((m) => m.disadvantage), [2]);
});

test('Formation Drills does not double a character\'s own Defensive Position, and follows the talent switches', async () => {
  await startBrace(kal);
  assert.equal(against(kal).length, 1, 'one entry, from the talent itself');
  await startBrace(ally);
  clearFeatures();
  registry.register(formationDrillsAlly);
  assert.equal(against(ally).length, 0, 'no Formation Drills talent registered, so no benefit');
});

const card = (id, formula, extra = {}) => ({ id, uuid: `ChatMessage.${id}`, damageRolls: [{ formula }], getFlag: () => undefined, ...extra });
const resolved = (outcome, id, message) => ({ attacker: kal, target: enemy, outcome, item: { type: 'action', system: { id } }, message });

test('Devastating Blow adds the dice only when the card lacks them', () => {
  registry.dispatch('attackResolved', [resolved('hit', 'devastating-blow', card('m1', '1d6 + 2'))]);
  assert.equal(prompts.length, 1);
  assert.deepEqual(prompts[0].data, { messageUuid: 'ChatMessage.m1', dice: '2d8' });
  registry.dispatch('attackResolved', [resolved('hit', 'devastating-blow', card('m1', '1d6 + 2'))]);
  assert.equal(prompts.length, 1, 'once per card');
  registry.dispatch('attackResolved', [resolved('hit', 'devastating-blow', card('m2', '2d8'))]);
  assert.equal(prompts.length, 1, 'the formula already has them');
  registry.dispatch('attackResolved', [resolved('graze', 'devastating-blow', card('m3', '1d6'))]);
  registry.dispatch('attackResolved', [resolved('hit', 'strike', card('m4', '1d6'))]);
  assert.equal(prompts.length, 1);
});

test('the Devastating Blow handler leaves a card alone that already has the dice', async () => {
  globalThis.fromUuid = async () => card('m5', '2d8 + 1');
  assert.deepEqual(await addDevastatingBlow({ data: { messageUuid: 'ChatMessage.m5', dice: '2d8' } }), {});
});

test('Wary lifts Surprised while there is focus, and not at 0 focus', async () => {
  giveStatus(kal, 'surprised');
  assert.equal(await refuseSurprise(kal), true);
  assert.equal(kal.statuses.has('surprised'), false);
  kal.system.resources.foc.value = 0;
  giveStatus(kal, 'surprised');
  assert.equal(await refuseSurprise(kal), false);
  assert.equal(kal.statuses.has('surprised'), true);
});

test('Wary cuts an involuntary focus loss by the Discipline ranks, to at least 1', async () => {
  assert.equal(await loseFocus(kal, 5), 3);
  assert.equal(kal.system.resources.foc.value, 2);
  assert.equal(await loseFocus(kal, 1), 1);
  assert.equal(await loseFocus(ally, 4), 4, 'a character without Wary loses all of it');
});

test('without the talent a loss is not reduced, and switching Wary off stops the reduction', async () => {
  const other = worldActor({ uuid: 'Actor.other', name: 'Other', system: { skills: { dis: { rank: 2 } }, resources: { foc: { value: 5, max: { value: 8 } } } } });
  globalThis.fromUuid = async (uuid) => ({ 'Actor.other': other, 'Actor.kal': kal })[uuid] ?? null;
  assert.equal(await loseFocus(other, 4), 4);
  globalThis.game.settings.get = () => ({ 'talent.wary': 'off' });
  assert.equal(await loseFocus(kal, 4), 4);
});
