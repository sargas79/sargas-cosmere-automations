import { test, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { DEFAULT_REACH, appliedDamageSince, attackKind, damageToRestore, flagKey, healthAfterUndo, isDecided, isUsed, protectable, reactionOutcome } from '../scripts/rules/reaction-defense.js';
import { _testing, decideOutcome, isReactionRoll, kindOf } from '../scripts/core/reaction-defense.js';
import { clearFeatures } from '../scripts/core/feature-store.js';
import { registry } from '../scripts/core/registry.js';
import { currentInvestiture } from '../scripts/core/investiture.js';
import { installWorld, worldActor } from './helpers/envoy.js';
import { uninstallGame } from './helpers/talents.js';

test('the attack kind comes from the item, else from its weapon', () => {
  assert.equal(attackKind({ attackType: 'ranged' }), 'ranged');
  assert.equal(attackKind({ attackType: null, parentAttackType: 'melee' }), 'melee');
  assert.equal(attackKind({ attackType: 'other' }), null);
  assert.equal(attackKind(null), null);
  assert.equal(DEFAULT_REACH, 5);
});

test('the test decides: reaching the attack total misses it, falling short grazes', () => {
  assert.equal(reactionOutcome(15, 15), 'miss');
  assert.equal(reactionOutcome(20, 15), 'miss');
  assert.equal(reactionOutcome(14, 15), 'graze');
});

test('only targets the attack hit can be protected, the defender always and allies only when asked and in reach', () => {
  const targets = [
    { uuid: 'Actor.me', outcome: 'hit' },
    { uuid: 'Actor.friend', outcome: 'hit' },
    { uuid: 'Actor.far', outcome: 'hit' },
    { uuid: 'Actor.safe', outcome: 'miss' },
  ];
  const isAllyInReach = (uuid) => uuid === 'Actor.friend' || uuid === 'Actor.safe';
  assert.deepEqual(protectable({ defender: 'Actor.me', targets, allies: false, isAllyInReach }), ['Actor.me']);
  assert.deepEqual(protectable({ defender: 'Actor.me', targets, allies: true, isAllyInReach }), ['Actor.me', 'Actor.friend']);
  assert.deepEqual(protectable({ defender: 'Actor.me', targets, allies: true, isAllyInReach, decided: { [flagKey('Actor.me')]: { outcome: 'graze' } } }), ['Actor.friend']);
});

test('flag keys and used marks', () => {
  assert.equal(flagKey('a', 'Scene.x.Actor.y'), 'a-Scene_x_Actor_y');
  assert.equal(isDecided({ 'Actor_a': {} }, 'Actor.a'), true);
  assert.equal(isDecided(null, 'Actor.a'), false);
  assert.equal(isUsed({ k: true }, 'k'), true);
  assert.equal(isUsed({ k: false }, 'k'), false);
});

const card = (id, timestamp, taken) => ({ id, timestamp, taken });

test('damage cards that landed on the target after the attack and can still be undone are found', () => {
  const cards = [
    card('old', 90, { target: 'Actor.me', health: 10, damageTaken: 4, undo: true }),
    card('now', 110, { target: 'Actor.me', health: 10, damageTaken: 4, undo: true }),
    card('other', 110, { target: 'Actor.you', health: 10, damageTaken: 4, undo: true }),
    card('undone', 110, { target: 'Actor.me', health: 6, damageTaken: 2, undo: false }),
    card('heal', 110, { target: 'Actor.me', health: 6, damageTaken: -3, undo: true }),
  ];
  assert.deepEqual(appliedDamageSince(cards, { targetUuid: 'Actor.me', since: 100 }).map((c) => c.id), ['now']);
});

test('the health given back follows the system\'s own undo and stops at the maximum', () => {
  assert.equal(damageToRestore({ health: 10, damageTaken: 4 }), 4);
  assert.equal(damageToRestore({ health: 3, damageTaken: 8 }), 3, 'damage beyond the health that was left');
  assert.deepEqual(healthAfterUndo(6, [card('a', 1, { health: 10, damageTaken: 4 })], 12), { restored: 4, health: 10 });
  assert.deepEqual(healthAfterUndo(9, [card('a', 1, { health: 10, damageTaken: 4 })], 10), { restored: 4, health: 10 });
  assert.deepEqual(healthAfterUndo(5, [], 10), { restored: 0, health: 5 });
});

test('a kind is read from the item or the weapon it belongs to', () => {
  assert.equal(kindOf({ system: { attack: { type: 'ranged' } } }), 'ranged');
  assert.equal(kindOf({ system: {}, parent: { system: { attack: { type: 'melee' } } } }), 'melee');
});

let defender;
let attacker;
let message;
let taken;
let hooks;

let counter = 0;
const fakeMessage = (flags) => {
  counter += 1;
  const msg = {
    id: `msg${counter}`,
    uuid: `ChatMessage.msg${counter}`,
    documentName: 'ChatMessage',
    timestamp: 100,
    flags,
    actorSource: attacker,
    itemSource: { system: { id: 'shot' }, getFlag: () => undefined, hasAttack: () => true },
    rolls: [],
    canUserModify: () => true,
    getFlag: (scope, key) => key.split('.').reduce((o, k) => o?.[k], flags[scope]),
    async setFlag(scope, key, value) {
      const parts = key.split('.');
      const last = parts.pop();
      parts.reduce((o, k) => ((flags[scope] ??= {}), (o[k] ??= {})), flags[scope] ??= {})[last] = value;
    },
  };
  return msg;
};

beforeEach(() => {
  clearFeatures();
  defender = worldActor({ uuid: 'Actor.defender', name: 'Defender', system: { resources: { inv: { value: 3, max: { value: 5 } }, hea: { value: 6, max: { value: 12 } } } } });
  attacker = worldActor({ uuid: 'Actor.attacker', name: 'Attacker' });
  taken = {
    id: 'dmg1',
    timestamp: 120,
    flags: { 'cosmere-rpg': { taken: { target: 'Actor.defender', health: 10, damageTaken: 4, undo: true } } },
    getFlag(scope, key) {
      return key.split('.').reduce((o, k) => o?.[k], this.flags[scope]);
    },
    canUserModify: () => true,
    async setFlag(scope, key, value) {
      this.flags[scope].taken.undo = value;
    },
  };
  message = fakeMessage({ 'sargas-cosmere-automations': {}, 'cosmere-rpg': {} });
  installWorld([defender, attacker]);
  const byUuid = globalThis.fromUuid;
  globalThis.fromUuid = async (uuid) => (uuid === message.uuid ? message : byUuid(uuid));
  globalThis.game.messages = { contents: [taken] };
  globalThis.game.i18n.format = (key, data) => `${key} ${JSON.stringify(data)}`;
  hooks = globalThis.game.hooks = [];
  globalThis.Hooks = { on() {}, callAll: (...args) => hooks.push(args) };
  globalThis.foundry = { ...globalThis.foundry, applications: { api: { DialogV2: { confirm: async () => true } } } };
});
afterEach(() => {
  clearFeatures();
  registry.setContextBinder(() => {});
  uninstallGame();
});

test('a reaction roll is told apart while the test runs', async () => {
  let during = null;
  defender.rollSkill = async () => {
    during = isReactionRoll(defender);
    return { total: 18 };
  };
  _testing.reacting.clear();
  const spec = { skill: 'trs', cost: 1, label: 'Soulcast Defense' };
  const done = await _testing.react(message, defender, defender, spec, 15);
  assert.equal(done, true);
  assert.equal(during, true);
  assert.equal(isReactionRoll(defender), false);
  assert.equal(currentInvestiture(defender), 2, 'one Investiture paid');
});

test('a passed test makes the attack miss, and the damage already applied is given back', async () => {
  defender.rollSkill = async () => ({ total: 18 });
  await _testing.react(message, defender, defender, { skill: 'trs', cost: 1, label: 'Soulcast Defense' }, 15);
  const stored = message.getFlag('sargas-cosmere-automations', 'reactionOutcomes.Actor_defender');
  assert.equal(stored.outcome, 'miss');
  assert.equal(defender.system.resources.hea.value, 10, '6 + 4 given back');
  assert.equal(taken.flags['cosmere-rpg'].taken.undo, false, "the system's own undo icon is switched off");
  assert.equal(message.getFlag('sargas-cosmere-automations', 'notes.reaction-Actor_defender').key, 'SARGAS_CA.Reactions.NoteMissRestored');
  assert.equal(hooks.some(([name, payload]) => name === 'sargas-cosmere-automations.attackResolved' && payload.outcome === 'miss' && payload.target === defender), true);
});

test('a failed test only grazes, and with no damage applied nothing is given back', async () => {
  taken.flags['cosmere-rpg'].taken.undo = false;
  defender.rollSkill = async () => ({ total: 9 });
  await _testing.react(message, defender, defender, { skill: 'trp', cost: 1, label: 'Realmic Evasion' }, 15);
  assert.equal(message.getFlag('sargas-cosmere-automations', 'reactionOutcomes.Actor_defender').outcome, 'graze');
  assert.equal(defender.system.resources.hea.value, 6);
  assert.equal(message.getFlag('sargas-cosmere-automations', 'notes.reaction-Actor_defender').key, 'SARGAS_CA.Reactions.NoteGraze');
});

test('a cancelled test gives the Investiture back and decides nothing', async () => {
  defender.rollSkill = async () => null;
  const done = await _testing.react(message, defender, defender, { skill: 'trs', cost: 1, label: 'x' }, 15);
  assert.equal(done, false);
  assert.equal(currentInvestiture(defender), 3);
  assert.equal(message.getFlag('sargas-cosmere-automations', 'reactionOutcomes'), undefined);
});

test('without the Investiture the reaction does not start', async () => {
  defender.system.resources.inv.value = 0;
  let rolled = false;
  defender.rollSkill = async () => (rolled = true);
  assert.equal(await _testing.react(message, defender, defender, { skill: 'trs', cost: 1, label: 'x' }, 15), false);
  assert.equal(rolled, false);
});

test('declining the give-back keeps the damage', async () => {
  globalThis.foundry.applications.api.DialogV2.confirm = async () => false;
  await decideOutcome(message, defender, 'miss', { defender, label: 'x', total: 20, attackTotal: 15 });
  assert.equal(defender.system.resources.hea.value, 6);
  assert.equal(message.getFlag('sargas-cosmere-automations', 'notes.reaction-Actor_defender').key, 'SARGAS_CA.Reactions.NoteMiss');
});

/* --- A reaction that raises the defense instead of testing (Tension Parry) --- */

const parry = { cost: 1, label: 'Tension Parry', defenseBonus: 2, defense: 13 };

test('a raised defense that the attack no longer reaches makes it miss, with no roll, and gives damage back', async () => {
  defender.rollSkill = async () => assert.fail('no test is rolled');
  assert.equal(await _testing.react(message, defender, defender, parry, 14), true);
  const stored = message.getFlag('sargas-cosmere-automations', 'reactionOutcomes.Actor_defender');
  assert.deepEqual([stored.outcome, stored.total, stored.attackTotal], ['miss', 15, 14]);
  assert.equal(currentInvestiture(defender), 2, 'one Investiture paid');
  assert.equal(defender.system.resources.hea.value, 10, '6 + 4 given back');
  assert.equal(message.getFlag('sargas-cosmere-automations', 'notes.reaction-Actor_defender').key, 'SARGAS_CA.Reactions.NoteRaisedMissRestored');
});

test('a raised defense that the attack still reaches only leaves a note, and the Investiture stays spent', async () => {
  assert.equal(await _testing.react(message, defender, defender, parry, 15), true);
  assert.equal(message.getFlag('sargas-cosmere-automations', 'reactionOutcomes'), undefined);
  assert.equal(message.getFlag('sargas-cosmere-automations', 'notes.reaction-Actor_defender').key, 'SARGAS_CA.Reactions.NoteStillHits');
  assert.equal(currentInvestiture(defender), 2);
  assert.equal(defender.system.resources.hea.value, 6);
});

test('a raised-defense reaction needs its Investiture too', async () => {
  defender.system.resources.inv.value = 0;
  assert.equal(await _testing.react(message, defender, defender, parry, 14), false);
  assert.equal(message.getFlag('sargas-cosmere-automations', 'reactionOutcomes'), undefined);
});
