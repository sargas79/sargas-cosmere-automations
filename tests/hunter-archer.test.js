import { test, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { countMaxDice, lostMoreThanHalf, lowestOf, steadierRange } from '../scripts/rules/hunter.js';
import { isRangedAttack } from '../scripts/rules/hunter.js';
import { clearFeatures } from '../scripts/core/feature-store.js';
import { registry } from '../scripts/core/registry.js';
import { getQuarry } from '../scripts/core/quarry.js';
import { setQuarryHandler } from '../scripts/features/talents/hunter/seek-quarry.js';
import { backstep, backstepHandler, combatTraining, combatTrainingHandler, sharpEye, sharpEyeFact, sharpEyeHandler, steadyAim, steadyAimDamageHandler, steadyAimStartHandler, taggingShot } from '../scripts/features/talents/hunter/archer.js';
import { hardy } from '../scripts/features/talents/agent/hardy.js';
import { installWorld, worldActor } from './helpers/envoy.js';
import { uninstallGame } from './helpers/talents.js';

test('lowest values: ties are all listed and non-numbers are ignored', () => {
  assert.deepEqual(lowestOf({ str: 2, spd: 1, int: 1, wil: 3 }).sort(), ['int', 'spd']);
  assert.deepEqual(lowestOf({ str: 2, spd: NaN }), ['str']);
  assert.deepEqual(lowestOf({}), []);
});

test('more than half lost means strictly under half of the maximum, and needs a maximum', () => {
  assert.equal(lostMoreThanHalf(4, 10), true);
  assert.equal(lostMoreThanHalf(5, 10), false);
  assert.equal(lostMoreThanHalf(0, 10), true);
  assert.equal(lostMoreThanHalf(3, 0), false);
  assert.equal(lostMoreThanHalf(3, null), false);
});

test('a longer range is half again as much, rounded down', () => {
  assert.equal(steadierRange(30), 45);
  assert.equal(steadierRange(35), 52);
  assert.equal(steadierRange(null), null);
  assert.equal(steadierRange(0), null);
});

test('dice that rolled their highest face are counted, discarded results are not', () => {
  const terms = [
    { faces: 6, results: [{ result: 6, active: true }, { result: 2, active: true }] },
    { faces: 4, results: [{ result: 4, active: true }, { result: 4, active: true, discarded: true }] },
    { number: 3 },
  ];
  assert.equal(countMaxDice(terms), 2);
  assert.equal(countMaxDice([]), 0);
  assert.equal(countMaxDice(undefined), 0);
});

test('only an item that says ranged is a ranged attack', () => {
  assert.equal(isRangedAttack({ system: { attack: { type: 'ranged' } } }), true);
  assert.equal(isRangedAttack({ system: { id: 'strike' }, parent: { system: { attack: { type: 'ranged' } } } }), true);
  assert.equal(isRangedAttack({ system: { attack: { type: 'melee' } } }), false);
  assert.equal(isRangedAttack({ system: {} }), false);
  assert.equal(isRangedAttack(null), false);
});

let hunter;
let wolf;
let prompts;
let env;

/** The prompts one handler raised (other talents react to the same attacks). @param {string} handler */
const raised = (handler) => prompts.filter((p) => p.handler === handler);

const TALENTS = ['seek-quarry', 'tagging-shot', 'backstep', 'combat-training', 'sharp-eye', 'steady-aim', 'hardy'];
const bow = { type: 'weapon', name: 'Longbow', system: { id: 'longbow', equipped: true, attack: { type: 'ranged', range: { value: 30, long: 60 } } } };

beforeEach(() => {
  clearFeatures();
  hunter = worldActor({ uuid: 'Actor.hunter', name: 'Hunter', talents: TALENTS, system: { tier: 2, skills: { prc: { rank: 3 } }, resources: { foc: { value: 5, max: { value: 8 } }, hea: { value: 10 } } } });
  hunter.items.push(bow);
  wolf = worldActor({
    uuid: 'Actor.wolf',
    name: 'Wolf',
    type: 'adversary',
    system: {
      attributes: { str: { value: 3 }, spd: { value: 2 }, int: { value: 1 }, wil: { value: 1 }, awa: { value: 2 }, pre: { value: 1 } },
      defenses: { phy: { value: 14 }, cog: { value: 11 }, spi: { value: 12 } },
      resources: { hea: { value: 4, max: { value: 10 } }, foc: { value: 3, max: { value: 4 } } },
    },
  });
  env = installWorld([hunter, wolf]);
  globalThis.game.actors = [hunter, wolf];
  globalThis.game.scenes = [];
  globalThis.game.combat = [...globalThis.game.combats][0];
  globalThis.game.combat.combatants.forEach((c, i) => (c.id = `c${i}`));
  globalThis.game.combats = [globalThis.game.combat];
  globalThis.game.user.id = 'u1';
  globalThis.ChatMessage = { getSpeaker: () => ({}), create: async (data) => env.chat.push(data) };
  env.chat = [];
  prompts = [];
  registry.setContextBinder((ctx) => {
    ctx.prompt = (options) => prompts.push({ ...options, featureId: ctx.feature.id, mode: ctx.mode });
  });
  for (const feature of [taggingShot, backstep, combatTraining, sharpEye, steadyAim, hardy]) registry.register(feature);
});
afterEach(() => {
  clearFeatures();
  registry.setContextBinder(() => {});
  delete globalThis.ChatMessage;
  uninstallGame();
});

const strike = (extra = {}) => ({ type: 'action', isStrikeAction: true, parent: bow, system: { id: 'strike-longbow' }, ...extra });
const resolved = (outcome, item, extra = {}) => ({ attacker: hunter, target: wolf, outcome, item, message: { id: 'm1', uuid: 'ChatMessage.m1', damageRolls: [{}], getFlag: () => undefined }, ...extra });

/* --- Tagging Shot --- */

test('Tagging Shot offers the quarry on a hit or a graze with its own attack, once per target', () => {
  const item = { type: 'action', system: { id: 'tagging-shot' } };
  registry.dispatch('attackResolved', [resolved('miss', item)]);
  assert.equal(raised('talent.seek-quarry.set').length, 0);
  registry.dispatch('attackResolved', [resolved('hit', item)]);
  registry.dispatch('attackResolved', [resolved('graze', item)]);
  assert.equal(raised('talent.seek-quarry.set').length, 1);
  assert.deepEqual(raised('talent.seek-quarry.set')[0].data, { targetUuid: 'Actor.wolf' });
  registry.dispatch('attackResolved', [resolved('hit', strike(), { message: { id: 'm2' } })]);
  assert.equal(raised('talent.seek-quarry.set').length, 1, 'another attack is not Tagging Shot');
});

test('applying the quarry handler from Tagging Shot makes the target the quarry', async () => {
  await setQuarryHandler.apply({ actor: hunter, data: { targetUuid: 'Actor.wolf' } });
  assert.equal(getQuarry(hunter), wolf);
});

/* --- Backstep --- */

test('Backstep is offered once after a ranged weapon attack, whatever the outcome, and only with the focus', () => {
  registry.dispatch('attackResolved', [resolved('miss', strike())]);
  registry.dispatch('attackResolved', [resolved('hit', strike())]);
  assert.equal(prompts.filter((p) => p.handler === 'talent.backstep.disengage').length, 1);
  registry.dispatch('attackResolved', [resolved('hit', { type: 'weapon', system: { id: 'sword', attack: { type: 'melee' } } }, { message: { id: 'm2' } })]);
  assert.equal(prompts.length, 1, 'a melee attack does not offer it');
  hunter.system.resources.foc.value = 1;
  registry.dispatch('attackResolved', [resolved('hit', strike(), { message: { id: 'm3' } })]);
  assert.equal(prompts.length, 1, 'not enough focus');
});

test('Backstep charges 2 focus, says so in chat, and Undo gives the focus back', async () => {
  const out = await backstepHandler.apply({ actor: hunter });
  assert.equal(hunter.system.resources.foc.value, 3);
  assert.equal(env.chat.length, 1);
  await backstepHandler.undo({ actor: hunter, undoData: out });
  assert.equal(hunter.system.resources.foc.value, 5);
  hunter.system.resources.foc.value = 1;
  await assert.rejects(() => backstepHandler.apply({ actor: hunter }));
  assert.equal(hunter.system.resources.foc.value, 1);
});

/* --- Combat Training --- */

test('Combat Training reacts to a graze with a weapon once per card', () => {
  registry.dispatch('attackResolved', [resolved('miss', strike())]);
  registry.dispatch('attackResolved', [resolved('hit', strike(), { message: { id: 'm2' } })]);
  assert.equal(raised('talent.combat-training.free').length, 0);
  const grazed = { message: { id: 'graze1', uuid: 'ChatMessage.g1', damageRolls: [{}], getFlag: () => undefined } };
  registry.dispatch('attackResolved', [resolved('graze', strike(), grazed)]);
  registry.dispatch('attackResolved', [resolved('graze', strike(), grazed)]);
  assert.equal(raised('talent.combat-training.free').length, 1);
  assert.equal(raised('talent.combat-training.free')[0].data.refund, false, 'default mode is auto: nothing is refunded');
});

test('Combat Training spends the once-per-round use, refunds focus only when asked, and refuses a second one', async () => {
  const first = await combatTrainingHandler.apply({ actor: hunter, data: { refund: true } });
  assert.deepEqual(first, { refunded: true, spent: true });
  assert.equal(hunter.system.resources.foc.value, 6);
  const second = await combatTrainingHandler.apply({ actor: hunter, data: { refund: true } });
  assert.deepEqual(second, { refunded: false, spent: false });
  assert.equal(hunter.system.resources.foc.value, 6);
  await combatTrainingHandler.undo({ actor: hunter, undoData: first });
  assert.equal(hunter.system.resources.foc.value, 5);
  const third = await combatTrainingHandler.apply({ actor: hunter, data: { refund: false } });
  assert.deepEqual(third, { refunded: false, spent: true });
  assert.equal(hunter.system.resources.foc.value, 5, 'no refund in auto mode');
  registry.dispatch('attackResolved', [resolved('graze', strike(), { message: { id: 'm9' } })]);
  assert.equal(raised('talent.combat-training.free').length, 0, 'the use is gone for this round');
});

/* --- Sharp Eye --- */

test('Sharp Eye is offered on a hit with its own test only', () => {
  const item = { type: 'action', system: { id: 'sharp-eye' } };
  registry.dispatch('attackResolved', [resolved('miss', item)]);
  registry.dispatch('attackResolved', [resolved('hit', strike(), { message: { id: 'm2' } })]);
  assert.equal(prompts.length, 0);
  registry.dispatch('attackResolved', [resolved('hit', item)]);
  assert.equal(prompts.length, 1);
  assert.equal(prompts[0].handler, 'talent.sharp-eye.reveal');
});

test('Sharp Eye reads the lowest attribute, the lowest defense and whether a resource is under half', () => {
  assert.match(sharpEyeFact(wolf, 'attribute'), /Attributes.int/);
  assert.match(sharpEyeFact(wolf, 'attribute'), /Attributes.wil/, 'a tie lists both');
  assert.match(sharpEyeFact(wolf, 'defense'), /Defenses.cog/);
  assert.match(sharpEyeFact(wolf, 'hea'), /ResourceLow/);
  assert.match(sharpEyeFact(wolf, 'foc'), /ResourceOk/);
  assert.match(sharpEyeFact(wolf, 'inv'), /ResourceOk/, 'a missing resource has not lost half');
});

test('Sharp Eye whispers the chosen fact to the user', async () => {
  globalThis.foundry = { applications: { api: { DialogV2: { prompt: async () => 'defense' } } } };
  await sharpEyeHandler.apply({ actor: hunter, data: { targetUuid: 'Actor.wolf' } });
  assert.equal(env.chat.length, 1);
  assert.deepEqual(env.chat[0].whisper, ['u1']);
  assert.match(env.chat[0].content, /Defenses.cog/);
  globalThis.foundry = { applications: { api: { DialogV2: { prompt: async () => null } } } };
  await assert.rejects(() => sharpEyeHandler.apply({ actor: hunter, data: { targetUuid: 'Actor.wolf' } }));
});

/* --- Steady Aim --- */

test('using Steady Aim offers it, and applying marks the turn and notes the longer ranges', async () => {
  registry.dispatch('useItem', [{ actor: hunter, system: { id: 'steady-aim' } }, {}]);
  assert.equal(prompts.length, 1);
  assert.equal(prompts[0].handler, 'talent.steady-aim.start');
  await steadyAimStartHandler.apply({ actor: hunter });
  assert.equal(hunter.flags.markers['steady-aim'][0].target, 'Actor.hunter');
  assert.equal(hunter.flags.markers['steady-aim'][0].scope, 'duration');
  assert.match(env.chat[0].content, /Longbow: 45\/90/);
  await steadyAimStartHandler.undo({ actor: hunter });
  assert.deepEqual(hunter.flags.markers['steady-aim'], []);
});

test('a ranged hit while steady offers Perception ranks as damage, once per card', async () => {
  await steadyAimStartHandler.apply({ actor: hunter });
  registry.dispatch('attackResolved', [resolved('miss', strike())]);
  registry.dispatch('attackResolved', [resolved('hit', { type: 'weapon', system: { id: 'sword', attack: { type: 'melee' } } }, { message: { id: 'm2', damageRolls: [{}], getFlag: () => undefined } })]);
  assert.equal(prompts.filter((p) => p.handler === 'talent.steady-aim.damage').length, 0);
  registry.dispatch('attackResolved', [resolved('hit', strike())]);
  registry.dispatch('attackResolved', [resolved('hit', strike())]);
  const offers = prompts.filter((p) => p.handler === 'talent.steady-aim.damage');
  assert.equal(offers.length, 1);
  assert.deepEqual(offers[0].data, { messageUuid: 'ChatMessage.m1' });
});

test('without Steady Aim running, a ranged hit offers nothing', () => {
  registry.dispatch('attackResolved', [resolved('hit', strike())]);
  assert.equal(prompts.filter((p) => p.handler === 'talent.steady-aim.damage').length, 0);
});

test('the Steady Aim damage rider adds the Perception ranks to the card', async () => {
  const added = [];
  const message = { uuid: 'ChatMessage.m1', damageRolls: [{ terms: [], resetFormula() {}, _evaluateTotal: () => 9, total: 9 }], rolls: [], getFlag: () => undefined, canUserModify: () => true, update: async (data) => added.push(data) };
  globalThis.fromUuid = async (uuid) => (uuid === 'ChatMessage.m1' ? message : null);
  globalThis.foundry = { dice: { terms: { OperatorTerm: class {}, NumericTerm: class {} } } };
  assert.deepEqual(await steadyAimDamageHandler.apply({ actor: hunter, data: { messageUuid: 'ChatMessage.m1' } }), { amount: 3 });
  assert.deepEqual(added[0]['flags.sargas-cosmere-automations.riders.steady-aim'], { label: 'SARGAS_CA.Talents.SteadyAim.Label', amount: 3 });
  hunter.system.skills.prc.rank = 0;
  assert.deepEqual(await steadyAimDamageHandler.apply({ actor: hunter, data: { messageUuid: 'ChatMessage.m1' } }), {});
});

/* --- Shared --- */

test('Hardy still matches a Hunter: maximum health +1 per level', () => {
  const spec = registry.effectsFor(hunter).find((e) => e.feature.id === 'talent.hardy').specs;
  assert.equal(spec.length, 1);
  assert.deepEqual(spec[0].changes.map((c) => [c.key, c.value]), [['system.resources.hea.max.bonus', '6']]);
});
