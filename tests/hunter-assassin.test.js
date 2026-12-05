import { test, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { fatalThrustDice, injuryPenalty, isDiscreet, isSensingTest, wieldsDiscreetWeapon } from '../scripts/rules/hunter.js';
import { clearFeatures } from '../scripts/core/feature-store.js';
import { registry } from '../scripts/core/registry.js';
import { clearQuarry, getQuarry, setQuarry } from '../scripts/core/quarry.js';
import { spendUse } from '../scripts/core/uses.js';
import { addFatalThrust, coldEyes, coldEyesHandler, fatalThrust, shadowing, startlingBlow, startlingHandler, swiftApplies, swiftKey, swiftStrike, swiftStrikes } from '../scripts/features/talents/hunter/assassin.js';
import { mighty } from '../scripts/features/talents/agent/spy.js';
import { installWorld, giveStatus, worldActor } from './helpers/envoy.js';
import { uninstallGame } from './helpers/talents.js';

test('Fatal Thrust adds 4d4 at tiers 1 and 2, then 6, 8 and 10 dice', () => {
  assert.deepEqual([1, 2, 3, 4, 5, 9].map(fatalThrustDice), ['4d4', '4d4', '6d4', '8d4', '10d4', '10d4']);
  assert.equal(fatalThrustDice(undefined), '4d4');
});

test('the injury roll drops by 2 for every die on its highest face', () => {
  assert.equal(injuryPenalty(2), 4);
  assert.equal(injuryPenalty(0), 0);
  assert.equal(injuryPenalty(-1), 0);
});

test('a Discreet weapon is one with the trait switched on, and only a held weapon counts', () => {
  const dagger = { type: 'weapon', system: { equipped: true, traits: { discreet: { active: true } } } };
  assert.equal(isDiscreet(dagger), true);
  assert.equal(isDiscreet({ system: { traits: { discreet: { active: false } } } }), false);
  assert.equal(isDiscreet(null), false);
  assert.equal(wieldsDiscreetWeapon([dagger]), true);
  assert.equal(wieldsDiscreetWeapon([{ ...dagger, system: { ...dagger.system, equipped: false } }]), false);
  assert.equal(wieldsDiscreetWeapon([{ type: 'armor', system: dagger.system }]), false);
  assert.equal(isSensingTest('prc'), true);
  assert.equal(isSensingTest('stl'), false);
});

let hunter;
let wolf;
let boar;
let ally;
let prompts;
let env;

const dagger = { type: 'weapon', id: 'w1', name: 'Dagger', system: { id: 'dagger', equipped: true, traits: { discreet: { active: true } } } };
const sword = { type: 'weapon', id: 'w2', name: 'Sword', system: { id: 'sword', equipped: true, traits: {} } };

beforeEach(() => {
  clearFeatures();
  hunter = worldActor({ uuid: 'Actor.hunter', name: 'Hunter', talents: ['seek-quarry', 'cold-eyes', 'fatal-thrust', 'shadowing', 'startling-blow', 'swift-strikes', 'mighty'], system: { tier: 2, resources: { foc: { value: 5, max: { value: 8 } }, hea: { value: 10 } } } });
  wolf = worldActor({ uuid: 'Actor.wolf', name: 'Wolf', type: 'adversary', system: { resources: { hea: { value: 0, max: { value: 10 } }, foc: { value: 2, max: { value: 4 } } } } });
  boar = worldActor({ uuid: 'Actor.boar', name: 'Boar', type: 'adversary', system: { resources: { hea: { value: 8, max: { value: 10 } }, foc: { value: 2, max: { value: 4 } } } } });
  ally = worldActor({ uuid: 'Actor.ally', name: 'Ally' });
  env = installWorld([hunter, wolf, boar, ally]);
  globalThis.game.actors = [hunter, wolf, boar, ally];
  globalThis.game.scenes = [];
  globalThis.game.combat = [...globalThis.game.combats][0];
  globalThis.game.combat.combatants.forEach((c, i) => (c.id = `c${i}`));
  globalThis.game.combats = [globalThis.game.combat];
  globalThis.canvas = { scene: { tokens: [{ actor: hunter }, { actor: wolf }, { actor: boar }, { actor: ally }] } };
  hunter.items.push(dagger, sword);
  prompts = [];
  registry.setContextBinder((ctx) => {
    ctx.prompt = (options) => prompts.push({ ...options, featureId: ctx.feature.id });
  });
  for (const feature of [coldEyes, fatalThrust, shadowing, startlingBlow, swiftStrikes, mighty]) registry.register(feature);
});
afterEach(() => {
  clearFeatures();
  registry.setContextBinder(() => {});
  delete globalThis.canvas;
  uninstallGame();
});

const raised = (handler) => prompts.filter((p) => p.handler === handler);
const thrust = { type: 'action', system: { id: 'fatal-thrust' } };
const resolved = (outcome, item, extra = {}) => ({ attacker: hunter, target: wolf, outcome, item, message: { id: 'm1', uuid: 'ChatMessage.m1', damageRolls: [{ formula: '1d6 + 2' }], getFlag: () => undefined }, ...extra });

/* --- Cold Eyes --- */

test('when the quarry falls, Cold Eyes offers focus and a new quarry', () => {
  registry.dispatch('quarryDown', [{ actor: hunter, quarry: wolf }]);
  assert.equal(raised('talent.cold-eyes.next').length, 1);
  assert.deepEqual(raised('talent.cold-eyes.next')[0].data, { quarryUuid: 'Actor.wolf' });
  registry.dispatch('quarryDown', [{ actor: ally, quarry: wolf }]);
  assert.equal(raised('talent.cold-eyes.next').length, 1, 'only for a Hunter with the talent');
});

test('Cold Eyes gives 1 focus and takes the chosen enemy as the new quarry, and Undo reverses both', async () => {
  await setQuarry(hunter, wolf);
  globalThis.foundry = { applications: { api: { DialogV2: { prompt: async () => 'Actor.boar' } } } };
  const out = await coldEyesHandler.apply({ actor: hunter, data: { quarryUuid: 'Actor.wolf' } });
  assert.equal(hunter.system.resources.foc.value, 6);
  assert.equal(getQuarry(hunter), boar);
  assert.deepEqual(out, { gained: 1, previousUuid: 'Actor.wolf', chosenUuid: 'Actor.boar' });
  await coldEyesHandler.undo({ actor: hunter, undoData: out });
  assert.equal(hunter.system.resources.foc.value, 5);
  assert.equal(getQuarry(hunter), wolf);
});

test('Cold Eyes still gives the focus when no new quarry is wanted or none is left', async () => {
  await setQuarry(hunter, wolf);
  globalThis.foundry = { applications: { api: { DialogV2: { prompt: async () => '' } } } };
  const out = await coldEyesHandler.apply({ actor: hunter, data: { quarryUuid: 'Actor.wolf' } });
  assert.equal(out.chosenUuid, null);
  assert.equal(getQuarry(hunter), wolf, 'the quarry is left alone');
  boar.system.resources.hea.value = 0;
  const none = await coldEyesHandler.apply({ actor: hunter, data: { quarryUuid: 'Actor.wolf' } });
  assert.equal(none.chosenUuid, null);
  assert.equal(hunter.system.resources.foc.value, 7);
  await clearQuarry(hunter);
});

/* --- Fatal Thrust --- */

test('Fatal Thrust has two advantages with a Discreet weapon and none without', () => {
  const mods = (ctx) => registry.collect('rollMods', hunter, ctx).map((m) => m.modifier).filter((m) => m.advantage);
  assert.deepEqual(mods({ item: thrust }).map((m) => m.advantage), [2]);
  assert.deepEqual(mods({ item: { ...thrust, parent: sword } }), [], 'the weapon of this Strike is not Discreet');
  assert.deepEqual(mods({ item: { ...thrust, parent: dagger } }).map((m) => m.advantage), [2]);
  assert.deepEqual(mods({ item: { type: 'action', system: { id: 'strike' } } }), []);
  dagger.system.equipped = false;
  assert.deepEqual(mods({ item: thrust }), []);
  dagger.system.equipped = true;
});

test('a hit with Fatal Thrust offers the tier dice once per card; a miss or another attack does not', () => {
  registry.dispatch('attackResolved', [resolved('miss', thrust)]);
  registry.dispatch('attackResolved', [resolved('hit', { type: 'action', system: { id: 'strike' } }, { message: { id: 'm2', damageRolls: [{}], getFlag: () => undefined } })]);
  assert.equal(raised('talent.fatal-thrust.add').length, 0);
  registry.dispatch('attackResolved', [resolved('hit', thrust)]);
  registry.dispatch('attackResolved', [resolved('hit', thrust)]);
  assert.equal(raised('talent.fatal-thrust.add').length, 1);
  assert.deepEqual(raised('talent.fatal-thrust.add')[0].data, { messageUuid: 'ChatMessage.m1', dice: '4d4' });
  hunter.system.tier = 4;
  registry.dispatch('attackResolved', [resolved('hit', thrust, { message: { id: 'm3', uuid: 'ChatMessage.m3', damageRolls: [{}], getFlag: () => undefined } })]);
  assert.equal(raised('talent.fatal-thrust.add')[1].data.dice, '8d4');
});

/** A damage card whose roll shows some dice, and that records what is written to it. */
function damageCard(formula, terms) {
  const roll = { formula, terms, resetFormula() {}, _evaluateTotal: () => 20, total: 20 };
  const updates = [];
  const flags = {};
  const message = {
    uuid: 'ChatMessage.m1',
    documentName: 'ChatMessage',
    damageRolls: [roll],
    rolls: [roll],
    canUserModify: () => true,
    getFlag: (scope, key) => key.split('.').reduce((o, k) => o?.[k], flags),
    async update(data) {
      updates.push(data);
      for (const [path, value] of Object.entries(data)) if (path.startsWith('flags.sargas-cosmere-automations.')) {
        const parts = path.replace('flags.sargas-cosmere-automations.', '').split('.');
        const last = parts.pop();
        parts.reduce((o, k) => (o[k] ??= {}), flags)[last] = value;
      }
    },
    async setFlag(scope, key, value) {
      const parts = key.split('.');
      const last = parts.pop();
      parts.reduce((o, k) => (o[k] ??= {}), flags)[last] = value;
    },
  };
  return { message, updates, roll };
}

test('Fatal Thrust adds the dice and notes the injury penalty for the dice on their highest face', async () => {
  const { message, updates } = damageCard('1d6', [{ faces: 6, results: [{ result: 6, active: true }] }]);
  globalThis.fromUuid = async () => message;
  globalThis.foundry = { dice: { terms: { OperatorTerm: class {}, NumericTerm: class {} } } };
  globalThis.Roll = class {
    async evaluate() {
      this.terms = [{ faces: 4, results: [{ result: 4, active: true }, { result: 2, active: true }] }];
      return this;
    }
  };
  const out = await addFatalThrust({ actor: hunter, data: { messageUuid: 'ChatMessage.m1', dice: '4d4' } });
  assert.deepEqual(out, { maxDice: 2 });
  assert.deepEqual(updates[0]['flags.sargas-cosmere-automations.riders.fatal-thrust'], { label: 'SARGAS_CA.Talents.FatalThrust.Label', dice: '4d4' });
  const note = message.getFlag('sargas-cosmere-automations', 'notes.fatal-thrust-injury');
  assert.equal(note.key, 'SARGAS_CA.Talents.FatalThrust.Injury');
  assert.equal(note.params.penalty, 4);
  delete globalThis.Roll;
});

test('Fatal Thrust adds no dice the formula already has, but still counts the highest faces', async () => {
  const { message, updates } = damageCard('1d6 + 4d4', [{ faces: 6, results: [{ result: 3, active: true }] }, { faces: 4, results: [{ result: 4, active: true }, { result: 4, active: true }, { result: 1, active: true }] }]);
  globalThis.fromUuid = async () => message;
  const out = await addFatalThrust({ actor: hunter, data: { messageUuid: 'ChatMessage.m1', dice: '4d4' } });
  assert.deepEqual(out, { maxDice: 2 });
  assert.equal(updates.length, 0, 'no rider was added to the roll');
  assert.equal(message.getFlag('sargas-cosmere-automations', 'notes.fatal-thrust-injury').params.penalty, 4);
});

/* --- Shadowing --- */

test('Shadowing: advantage on Stealth with the quarry targeted', async () => {
  await setQuarry(hunter, wolf);
  const mods = (ctx) => registry.collect('rollMods', hunter, ctx).map((m) => m.modifier).filter((m) => m.label?.includes('Shadowing'));
  assert.equal(mods({ skillId: 'stl', targets: [wolf] }).length, 1);
  assert.equal(mods({ skillId: 'stl', targets: [boar] }).length, 0);
  assert.equal(mods({ skillId: 'ath', targets: [wolf] }).length, 0);
  assert.equal(mods({ skillId: 'stl', targets: [] }).length, 0);
});

test('Shadowing: the quarry tests at a disadvantage to sense the Hunter, and nobody else does', async () => {
  await setQuarry(hunter, wolf);
  const mods = (roller, skillId) => registry.collect('targetRollMods', hunter, { skillId, attacker: roller, target: hunter, isAttack: false }).map((m) => m.modifier);
  assert.deepEqual(mods(wolf, 'prc').map((m) => m.disadvantage), [true]);
  assert.deepEqual(mods(boar, 'prc'), []);
  assert.deepEqual(mods(wolf, 'ath'), []);
});

/* --- Startling Blow --- */

test('Startling Blow offers Surprised on a hit or a graze with its own attack, once per target', () => {
  const item = { type: 'action', system: { id: 'startling-blow' } };
  registry.dispatch('attackResolved', [resolved('miss', item)]);
  assert.equal(raised('talent.startling-blow.surprise').length, 0);
  registry.dispatch('attackResolved', [resolved('hit', item)]);
  registry.dispatch('attackResolved', [resolved('graze', item)]);
  assert.equal(raised('talent.startling-blow.surprise').length, 1);
  assert.deepEqual(raised('talent.startling-blow.surprise')[0].data, { targetUuid: 'Actor.wolf' });
});

test('applying Startling Blow makes the target Surprised, and Undo removes it only when it was added', async () => {
  const out = await startlingHandler.apply({ data: { targetUuid: 'Actor.boar' } });
  assert.equal(boar.statuses.has('surprised'), true);
  assert.deepEqual(out, { created: true });
  giveStatus(boar, 'surprised'); // the system's status effect that the toggle creates
  await startlingHandler.undo({ data: { targetUuid: 'Actor.boar' }, undoData: out });
  assert.equal(boar.statuses.has('surprised'), false);
  giveStatus(boar, 'surprised');
  const again = await startlingHandler.apply({ data: { targetUuid: 'Actor.boar' } });
  assert.deepEqual(again, { created: false });
  await startlingHandler.undo({ data: { targetUuid: 'Actor.boar' }, undoData: again });
  assert.equal(boar.statuses.has('surprised'), true, 'a Surprised that was already there stays');
});

/* --- Swift Strikes --- */

const strikeItem = (calls = []) => ({ isStrikeAction: true, parent: { id: 'w1', type: 'weapon' }, system: { id: 'strike-dagger' }, use: async (options) => calls.push(options) && { total: 12 } });
const cardOf = (id = 'm1', author = 'u1') => ({ id, author: { id: author } });

test('the Swift Strikes button shows on the latest Strike card of the viewer only, with the focus and the weapon unused', () => {
  const strike = strikeItem();
  const input = { actor: hunter, message: cardOf(), strike, latestId: 'm1' };
  assert.equal(swiftApplies(input), true);
  assert.equal(swiftApplies({ ...input, latestId: 'm0' }), false, 'an older card');
  assert.equal(swiftApplies({ ...input, message: cardOf('m1', 'u2') }), false, 'another user\'s card');
  assert.equal(swiftApplies({ ...input, strike: { ...strike, isStrikeAction: false } }), false);
  hunter.system.resources.foc.value = 0;
  assert.equal(swiftApplies(input), false);
});

test('a Swift Strike spends focus and the weapon\'s use, makes the Strike, and the weapon cannot do it twice in a turn', async () => {
  const calls = [];
  const strike = strikeItem(calls);
  assert.equal(await swiftStrike(hunter, strike), true);
  assert.equal(hunter.system.resources.foc.value, 4);
  assert.deepEqual(calls, [{ actor: hunter }]);
  assert.equal(swiftApplies({ actor: hunter, message: cardOf(), strike, latestId: 'm1' }), false);
  assert.equal(await swiftStrike(hunter, strike), false);
  assert.equal(hunter.system.resources.foc.value, 4);
  assert.equal(env.notes.at(-1)[0], 'warn');
  const other = { ...strikeItem(calls), parent: { id: 'w2', type: 'weapon' } };
  assert.equal(await swiftStrike(hunter, other), true, 'another weapon has its own second Strike');
});

test('a failed Swift Strike gives the focus and the use back', async () => {
  const strike = { ...strikeItem(), use: async () => { throw new Error('no ammo'); } };
  await assert.rejects(() => swiftStrike(hunter, strike), /no ammo/);
  assert.equal(hunter.system.resources.foc.value, 5);
  assert.equal(await spendUse(hunter, swiftKey(strike), { scope: 'turn' }), true, 'the use is still there');
});

test('a Strike the player cancels costs nothing', async () => {
  const strike = { ...strikeItem(), use: async () => null };
  assert.equal(await swiftStrike(hunter, strike), false);
  assert.equal(hunter.system.resources.foc.value, 5);
  assert.equal(await spendUse(hunter, swiftKey(strike), { scope: 'turn' }), true);
});

test('without the focus the second Strike is refused and nothing is spent', async () => {
  hunter.system.resources.foc.value = 0;
  assert.equal(await swiftStrike(hunter, strikeItem()), false);
  assert.equal(await spendUse(hunter, swiftKey(strikeItem()), { scope: 'turn' }), true);
});

test('Mighty still matches a Hunter', () => {
  registry.dispatch('attackResolved', [resolved('hit', { type: 'weapon', system: { id: 'dagger' } }, { message: { id: 'mm', uuid: 'ChatMessage.mm', damageRolls: [{}], getFlag: () => undefined } })]);
  assert.equal(raised('talent.mighty.add').length, 1);
});
