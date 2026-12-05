import { test, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { chargedArmor, chargesAfter, doubleDiceSpecs, handsInUse, isSmaller, pushDistance, pushFallDice, shatterQualifies, wearsShardplate } from '../scripts/rules/warrior.js';
import { clearFeatures } from '../scripts/core/feature-store.js';
import { registry } from '../scripts/core/registry.js';
import { doubleDamage, meteoricLeap, proneHandler, shatteringBlow, shatteringHandler } from '../scripts/features/talents/warrior/shardbearer.js';
import { giveStatus, installWorld, worldActor } from './helpers/envoy.js';
import { uninstallGame } from './helpers/talents.js';

test('Shardplate is armor that is worn and named so', () => {
  assert.equal(wearsShardplate([{ type: 'armor', name: 'Shardplate', system: { equipped: true } }]), true);
  assert.equal(wearsShardplate([{ type: 'armor', name: 'Shardplate', system: { equipped: false } }]), false);
  assert.equal(wearsShardplate([{ type: 'armor', name: 'Leather', system: { equipped: true } }]), false);
  assert.equal(wearsShardplate([{ type: 'weapon', name: 'Shardplate', system: { equipped: true } }]), false);
});

test('doubling adds as many dice as the roll had, per die size', () => {
  assert.deepEqual(doubleDiceSpecs([{ faces: 8, number: 2 }, { faces: 8, number: 1 }, { faces: 6, number: 1 }, { operator: '+' }, { number: 3 }]), ['3d8', '1d6']);
  assert.deepEqual(doubleDiceSpecs([{ number: 4 }]), []);
  assert.deepEqual(doubleDiceSpecs([{ faces: 7, number: 2 }]), [], 'only the standard dice');
});

test('Prone needs a strictly lower Strength score', () => {
  assert.equal(isSmaller({ attacker: 6, target: 4 }), true);
  assert.equal(isSmaller({ attacker: 6, target: 6 }), false);
  assert.equal(isSmaller({ attacker: 6, target: undefined }), false);
});

test('Shattering Blow works unarmed, two-handed or with a free hand', () => {
  assert.equal(shatterQualifies({ unarmed: true, twoHanded: false, handsInUse: 2 }), true);
  assert.equal(shatterQualifies({ unarmed: false, twoHanded: true, handsInUse: 2 }), true);
  assert.equal(shatterQualifies({ unarmed: false, twoHanded: false, handsInUse: 1 }), true);
  assert.equal(shatterQualifies({ unarmed: false, twoHanded: false, handsInUse: 2 }), false);
  const held = (hold) => ({ system: { equipped: true, equip: { type: 'hold', hold } } });
  assert.equal(handsInUse([held('one_handed'), held('one_handed')]), 2);
  assert.equal(handsInUse([held('two_handed')]), 2);
  assert.equal(handsInUse([{ system: { equipped: false, equip: { type: 'hold', hold: 'one_handed' } } }, { system: { equipped: true, equip: { type: 'wear' } } }]), 0);
});

test('the armor that loses a charge is the worn one that has some', () => {
  const plate = { type: 'armor', system: { equipped: true, resources: { charges: { value: 3 } } } };
  assert.equal(chargedArmor([{ type: 'armor', system: { equipped: true, resources: { charges: { value: 0 } } } }, { type: 'armor', system: { equipped: false, resources: { charges: { value: 2 } } } }, plate]), plate);
  assert.equal(chargedArmor([{ type: 'armor', system: { equipped: true } }]), null);
  assert.equal(chargesAfter({ value: 3, max: 3, delta: -1 }), 2);
  assert.equal(chargesAfter({ value: 0, max: 3, delta: -1 }), 0);
  assert.equal(chargesAfter({ value: 3, max: 3, delta: 1 }), 3);
});

test('the push is 5 feet plus 5 for each Strength point above 5, with 1d6 per 10 feet on a hard stop', () => {
  assert.deepEqual([3, 5, 6, 7].map(pushDistance), [5, 5, 10, 15]);
  assert.deepEqual([5, 10, 15].map(pushFallDice), [0, 1, 1]);
});

let kal;
let guard;
let prompts;

const card = (extra = {}) => ({ id: 'm1', uuid: 'ChatMessage.m1', damageRolls: [{ formula: '2d8 + 2', terms: [{ faces: 8, number: 2 }] }], getFlag: () => undefined, ...extra });
const resolved = (outcome, item, extra = {}) => ({ attacker: kal, target: guard, outcome, item, message: card(), ...extra });
const leap = { type: 'action', system: { id: 'meteoric-leap' } };
const strike = { type: 'action', isStrikeAction: true, system: { id: 'strike' }, parent: { type: 'weapon', system: { id: 'sword', equip: { type: 'hold', hold: 'one_handed' }, attack: { type: 'melee' } } } };

beforeEach(() => {
  clearFeatures();
  kal = worldActor({ uuid: 'Actor.kal', name: 'Kal', talents: ['meteoric-leap', 'shattering-blow'], system: { tier: 2, attributes: { str: { value: 6 } }, resources: { foc: { value: 5, max: { value: 8 } }, hea: { value: 10 } } } });
  guard = worldActor({ uuid: 'Actor.guard', name: 'Guard', type: 'adversary', system: { attributes: { str: { value: 4 } }, resources: { foc: { value: 2, max: { value: 4 } }, hea: { value: 10 } } } });
  installWorld([kal, guard]);
  prompts = [];
  registry.setContextBinder((ctx) => {
    ctx.prompt = (options) => prompts.push({ ...options, featureId: ctx.feature.id });
  });
  registry.register(meteoricLeap);
});
afterEach(() => {
  clearFeatures();
  registry.setContextBinder(() => {});
  uninstallGame();
});

test('Meteoric Leap has advantage only in Shardplate, and only on its own action', () => {
  const mods = (item) => registry.collect('rollMods', kal, { item }).map((m) => m.modifier);
  assert.deepEqual(mods(leap), []);
  kal.items.push({ type: 'armor', name: 'Shardplate', system: { equipped: true } });
  assert.equal(mods(leap).length, 1);
  assert.deepEqual(mods({ type: 'action', system: { id: 'strike' } }), []);
});

test('a Meteoric Leap hit offers doubled dice once per card and Prone on each smaller target', () => {
  registry.dispatch('attackResolved', [resolved('miss', leap)]);
  assert.equal(prompts.length, 0);
  registry.dispatch('attackResolved', [resolved('hit', leap)]);
  assert.deepEqual(prompts.map((p) => p.handler), ['talent.meteoric-leap.double', 'talent.meteoric-leap.prone']);
  assert.deepEqual(prompts[1].data, { targetUuid: 'Actor.guard' });
  const second = worldActor({ uuid: 'Actor.big', name: 'Big', type: 'adversary', system: { attributes: { str: { value: 7 } } } });
  registry.dispatch('attackResolved', [resolved('hit', leap, { target: second })]);
  assert.deepEqual(prompts.map((p) => p.handler), ['talent.meteoric-leap.double', 'talent.meteoric-leap.prone'], 'the bigger target is not knocked down and the card is not doubled twice');
  registry.dispatch('attackResolved', [resolved('hit', { type: 'action', system: { id: 'strike' } }, { message: card({ id: 'm2' }) })]);
  assert.equal(prompts.length, 2);
});

test('the Prone handler adds the condition and removes it on undo', async () => {
  const out = await proneHandler.apply({ data: { targetUuid: 'Actor.guard' } });
  assert.equal(guard.statuses.has('prone'), true);
  assert.equal(out.created, true);
  giveStatus(guard, 'prone');
  await proneHandler.undo({ data: { targetUuid: 'Actor.guard' }, undoData: out });
  assert.equal(guard.statuses.has('prone'), false);
});

test('doubling adds a rider with the same dice', async () => {
  const added = [];
  const message = {
    uuid: 'ChatMessage.m7',
    documentName: 'ChatMessage',
    damageRolls: [{ formula: '2d8 + 2', total: 11, terms: [{ faces: 8, number: 2 }, { operator: '+' }, { number: 2 }], resetFormula() {}, _evaluateTotal: () => 20 }],
    rolls: [],
    getFlag: () => undefined,
    canUserModify: () => true,
    async update(data) {
      added.push(data);
    },
  };
  globalThis.fromUuid = async () => message;
  globalThis.foundry = { dice: { terms: { OperatorTerm: class { constructor(o) { Object.assign(this, o); } }, NumericTerm: class {} } } };
  globalThis.Roll = class {
    constructor(formula) { this.formula = formula; this.terms = [{ faces: 8, number: 2 }]; }
    async evaluate() { return this; }
  };
  const out = await doubleDamage({ data: { messageUuid: 'ChatMessage.m7' } });
  assert.deepEqual(out.added, ['2d8']);
  assert.equal(Object.keys(added[0]).some((key) => key.endsWith('riders.meteoric-leap')), true);
  delete globalThis.Roll;
});

test('Shattering Blow is offered on a melee hit with a free hand, once per target, with the focus to pay', () => {
  registry.register(shatteringBlow);
  registry.dispatch('attackResolved', [resolved('hit', strike)]);
  assert.equal(prompts.length, 1);
  assert.deepEqual(prompts[0].data, { targetUuid: 'Actor.guard', messageUuid: 'ChatMessage.m1', strength: 6 });
  registry.dispatch('attackResolved', [resolved('hit', strike)]);
  assert.equal(prompts.length, 1);
  // A one-handed weapon and a shield: no hand free.
  kal.items.push({ type: 'weapon', system: { equipped: true, equip: { type: 'hold', hold: 'one_handed' } } }, { type: 'armor', system: { equipped: true, equip: { type: 'hold', hold: 'one_handed' } } });
  registry.dispatch('attackResolved', [resolved('hit', strike, { message: card({ id: 'm2' }) })]);
  assert.equal(prompts.length, 1, 'hands full');
  strike.parent.system.equip.hold = 'two_handed';
  registry.dispatch('attackResolved', [resolved('hit', strike, { message: card({ id: 'm3' }) })]);
  assert.equal(prompts.length, 2, 'a two-handed weapon always qualifies');
  strike.parent.system.equip.hold = 'one_handed';
  registry.dispatch('attackResolved', [resolved('graze', strike, { message: card({ id: 'm4' }) })]);
  registry.dispatch('attackResolved', [resolved('hit', { ...strike, parent: { ...strike.parent, system: { ...strike.parent.system, attack: { type: 'ranged' } } } }, { message: card({ id: 'm5' }) })]);
  assert.equal(prompts.length, 2, 'a melee hit only');
  kal.system.resources.foc.value = 1;
  registry.dispatch('attackResolved', [resolved('hit', { type: 'action', system: { id: 'unarmed-attack' } }, { message: card({ id: 'm6' }) })]);
  assert.equal(prompts.length, 2, 'not enough focus');
});

test('the Shattering Blow handler pays, takes a charge off the target armor and undoes', async () => {
  const armor = { type: 'armor', uuid: 'Actor.guard.Item.plate', documentName: 'Item', system: { equipped: true, resources: { charges: { value: 2, max: 3 } } }, canUserModify: () => true };
  armor.update = async (changes) => {
    armor.system.resources.charges.value = changes['system.resources.charges.value'];
  };
  guard.items.push(armor);
  const documents = { 'Actor.kal': kal, 'Actor.guard': guard, [armor.uuid]: armor, 'ChatMessage.m1': { uuid: 'ChatMessage.m1', documentName: 'ChatMessage', canUserModify: () => true, getFlag: () => undefined, setFlag: async () => {} } };
  globalThis.fromUuid = async (uuid) => documents[uuid] ?? null;
  const out = await shatteringHandler.apply({ actor: kal, data: { targetUuid: 'Actor.guard', messageUuid: 'ChatMessage.m1', strength: 6 } });
  assert.equal(kal.system.resources.foc.value, 3);
  assert.equal(armor.system.resources.charges.value, 1);
  assert.equal(out.itemUuid, armor.uuid);
  await shatteringHandler.undo({ actor: kal, undoData: out });
  assert.equal(kal.system.resources.foc.value, 5);
  assert.equal(armor.system.resources.charges.value, 2);
  armor.system.resources.charges.value = 0;
  const none = await shatteringHandler.apply({ actor: kal, data: { targetUuid: 'Actor.guard', messageUuid: 'ChatMessage.m1', strength: 6 } });
  assert.equal(none.itemUuid, null, 'no charge to lose, the focus is still paid');
  kal.system.resources.foc.value = 1;
  await assert.rejects(() => shatteringHandler.apply({ actor: kal, data: { targetUuid: 'Actor.guard', strength: 6 } }));
});
