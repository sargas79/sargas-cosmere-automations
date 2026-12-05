import { test, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { damageIgnoringDeflect, feintingFocusLoss, signatureOpportunity, weaponTypeOf, weaponTypeOptions, witsEndDice } from '../scripts/rules/warrior.js';
import { defenseTypeFor } from '../scripts/rules/attack-outcome.js';
import { isWeaponOrUnarmedAttack } from '../scripts/rules/attacks.js';
import { clearFeatures } from '../scripts/core/feature-store.js';
import { registry } from '../scripts/core/registry.js';
import { chooseSignatureWeapon, chosenWeaponType, clearPendingIgnore, feintingHandler, feintingStrike, ignoreDeflect, signatureWeapon, witsEnd, witsEndHandler } from '../scripts/features/talents/warrior/duelist.js';
import { installWorld, worldActor } from './helpers/envoy.js';
import { uninstallGame } from './helpers/talents.js';

test('Feinting Strike drains the Intimidation ranks on a hit and half of them (rounded up) on a graze', () => {
  assert.equal(feintingFocusLoss({ outcome: 'hit', ranks: 3 }), 3);
  assert.equal(feintingFocusLoss({ outcome: 'graze', ranks: 3 }), 2);
  assert.equal(feintingFocusLoss({ outcome: 'graze', ranks: 4 }), 2);
  assert.equal(feintingFocusLoss({ outcome: 'miss', ranks: 4 }), 0);
  assert.equal(feintingFocusLoss({ outcome: 'hit', ranks: -1 }), 0);
});

test('Signature Weapon widens the range by 1, and by 2 from tier 3', () => {
  assert.deepEqual([1, 2, 3, 4, 5].map(signatureOpportunity), [1, 1, 2, 2, 2]);
});

test('the weapon type is the weapon, or the weapon a Strike belongs to', () => {
  assert.equal(weaponTypeOf({ type: 'weapon', id: 'longspear' }), 'longspear');
  assert.equal(weaponTypeOf({ type: 'action', id: 'strike', parentType: 'weapon', parentId: 'sword' }), 'sword');
  assert.equal(weaponTypeOf({ type: 'action', id: 'dodge' }), null);
  assert.equal(weaponTypeOf(null), null);
});

test('the weapon types on offer come from weapon expertises, else from owned weapons', () => {
  const expertises = [{ type: 'weapon', id: 'longspear' }, { type: 'cultural', id: 'alethi' }, { type: 'weapon', id: 'sword', label: 'Swords' }];
  assert.deepEqual(weaponTypeOptions(expertises, [], (id) => id.toUpperCase()), [{ value: 'longspear', label: 'LONGSPEAR' }, { value: 'sword', label: 'Swords' }]);
  assert.deepEqual(weaponTypeOptions([], [{ id: 'axe', name: 'Axe' }]), [{ value: 'axe', label: 'Axe' }]);
  assert.deepEqual(weaponTypeOptions([], []), []);
});

test("Wit's End adds 4d6, then 6, 8 and 10 dice", () => {
  assert.deepEqual([1, 2, 3, 4, 5, 9].map(witsEndDice), ['4d6', '4d6', '6d6', '8d6', '10d6', '10d6']);
});

test('damage that skips deflect gets the deflect back, never more than was rolled', () => {
  assert.equal(damageIgnoringDeflect({ calculated: 7, deflect: 3, cardTotal: 10 }), 10);
  assert.equal(damageIgnoringDeflect({ calculated: 0, deflect: 5, cardTotal: 4 }), 4);
  assert.equal(damageIgnoringDeflect({ calculated: 10, deflect: 3, cardTotal: 10 }), 10, 'damage that never met deflect is left alone');
  assert.equal(damageIgnoringDeflect({ calculated: 6, deflect: 3, cardTotal: 20 }), 9);
});

test('the talents are weapon attacks, and the Cognitive ones say so', () => {
  assert.equal(defenseTypeFor(undefined, 'feinting-strike'), 'cog');
  assert.equal(defenseTypeFor(undefined, 'wits-end'), 'cog');
  assert.equal(isWeaponOrUnarmedAttack({ id: 'wits-end' }), true);
  assert.equal(isWeaponOrUnarmedAttack({ id: 'feinting-strike' }), true);
});

let kal;
let guard;
let prompts;
let notes;

const talent = (id) => ({ type: 'talent', name: id, uuid: `Item.${id}`, system: { id }, effects: [], flags: {}, getFlag(scope, key) { return this.flags[key]; } });

beforeEach(() => {
  clearFeatures();
  clearPendingIgnore();
  kal = worldActor({ uuid: 'Actor.kal', name: 'Kal', talents: [], system: { tier: 2, skills: { inm: { rank: 3 } }, resources: { foc: { value: 5, max: { value: 8 } }, hea: { value: 10 } } } });
  guard = worldActor({ uuid: 'Actor.guard', name: 'Guard', type: 'adversary', system: { resources: { foc: { value: 4, max: { value: 4 } }, hea: { value: 10 } } } });
  installWorld([kal, guard]);
  notes = [];
  globalThis.ChatMessage = { create: async (data) => notes.push(data), getSpeaker: () => ({}) };
  prompts = [];
  registry.setContextBinder((ctx) => {
    ctx.prompt = (options) => prompts.push({ ...options, featureId: ctx.feature.id });
  });
});
afterEach(() => {
  clearFeatures();
  registry.setContextBinder(() => {});
  delete globalThis.ChatMessage;
  uninstallGame();
});

const card = (extra = {}) => ({ id: 'm1', uuid: 'ChatMessage.m1', damageRolls: [{ formula: '1d8 + 2', total: 9 }], getFlag: () => undefined, ...extra });
const resolved = (outcome, id, extra = {}) => ({ attacker: kal, target: guard, outcome, item: { type: 'action', system: { id } }, message: card(), ...extra });

test('Feinting Strike offers the focus loss once per target, and not on a miss', () => {
  kal.items.push(talent('feinting-strike'));
  registry.register(feintingStrike);
  registry.dispatch('attackResolved', [resolved('miss', 'feinting-strike')]);
  assert.equal(prompts.length, 0);
  registry.dispatch('attackResolved', [resolved('hit', 'feinting-strike')]);
  registry.dispatch('attackResolved', [resolved('graze', 'feinting-strike')]);
  assert.equal(prompts.length, 1, 'once per card and target');
  assert.deepEqual(prompts[0].data, { targetUuid: 'Actor.guard', amount: 3, reaction: true });
  registry.dispatch('attackResolved', [resolved('graze', 'feinting-strike', { message: card({ id: 'm2' }) })]);
  assert.deepEqual(prompts[1].data, { targetUuid: 'Actor.guard', amount: 2, reaction: false });
  registry.dispatch('attackResolved', [resolved('hit', 'strike', { message: card({ id: 'm3' }) })]);
  assert.equal(prompts.length, 2, 'only its own action');
});

test('the Feinting Strike handler drains the focus, notes the reaction and undoes', async () => {
  const out = await feintingHandler.apply({ data: { targetUuid: 'Actor.guard', amount: 3, reaction: true } });
  assert.equal(out.lost, 3);
  assert.equal(guard.system.resources.foc.value, 1);
  assert.equal(notes.length, 1);
  await feintingHandler.undo({ data: { targetUuid: 'Actor.guard' }, undoData: out });
  assert.equal(guard.system.resources.foc.value, 4);
});

test('Signature Weapon: the choice is stored on the talent and widens the range for that weapon type only', async () => {
  const item = talent('signature-weapon');
  kal.items.push(item);
  kal.system.expertises = { contents: [{ type: 'weapon', id: 'sword' }, { type: 'weapon', id: 'longspear' }] };
  globalThis.foundry = { applications: { api: { DialogV2: { prompt: async () => 'longspear' } } } };
  item.setFlag = async (scope, key, value) => {
    item.flags[key] = value;
  };
  globalThis.fromUuid = async (uuid) => (uuid === item.uuid ? item : null);
  globalThis.game.user.isGM = true;
  item.documentName = 'Item';
  item.canUserModify = () => true;
  registry.register(signatureWeapon);
  const mods = (strikeOf) => registry.collect('rollMods', kal, { item: strikeOf }).map((m) => m.modifier);
  const spear = { type: 'action', system: { id: 'strike' }, parent: { type: 'weapon', system: { id: 'longspear' } } };
  assert.deepEqual(mods(spear), [], 'nothing before a weapon type is chosen');
  assert.equal(await chooseSignatureWeapon(kal, item), 'longspear');
  assert.equal(chosenWeaponType(item), 'longspear');
  assert.deepEqual(mods(spear).map((m) => m.opportunity), [1]);
  kal.system.tier = 3;
  assert.deepEqual(mods(spear).map((m) => m.opportunity), [2]);
  assert.deepEqual(mods({ type: 'action', system: { id: 'strike' }, parent: { type: 'weapon', system: { id: 'sword' } } }), []);
  assert.deepEqual(mods({ type: 'weapon', system: { id: 'longspear' } }).map((m) => m.opportunity), [2], 'the weapon itself counts');
  assert.deepEqual(mods(undefined), []);
});

test("Wit's End offers the dice and the deflect mark once, and leaves the dice out when the formula has them", () => {
  kal.items.push(talent('wits-end'));
  registry.register(witsEnd);
  registry.dispatch('attackResolved', [resolved('hit', 'wits-end')]);
  registry.dispatch('attackResolved', [resolved('hit', 'wits-end')]);
  assert.equal(prompts.length, 1);
  assert.deepEqual(prompts[0].data, { messageUuid: 'ChatMessage.m1', dice: '4d6' });
  registry.dispatch('attackResolved', [resolved('hit', 'wits-end', { message: card({ id: 'm2', uuid: 'ChatMessage.m2', damageRolls: [{ formula: '4d6', total: 14 }] }) })]);
  assert.equal(prompts[1].data.dice, null);
  registry.dispatch('attackResolved', [resolved('graze', 'wits-end', { message: card({ id: 'm3' }) })]);
  registry.dispatch('attackResolved', [resolved('miss', 'wits-end', { message: card({ id: 'm4' }) })]);
  assert.equal(prompts.length, 2, 'a hit only');
});

test("Wit's End warns when a target still has focus", () => {
  kal.items.push(talent('wits-end'));
  registry.register(witsEnd);
  const env = installWorld([kal, guard]);
  globalThis.game.user.targets = new Set([{ actor: guard }]);
  registry.dispatch('preUseItem', [{ actor: kal, system: { id: 'wits-end' } }, {}]);
  assert.equal(env.notes.filter(([kind]) => kind === 'warn').length, 1);
  guard.system.resources.foc.value = 0;
  registry.dispatch('preUseItem', [{ actor: kal, system: { id: 'wits-end' } }, {}]);
  assert.equal(env.notes.filter(([kind]) => kind === 'warn').length, 1, 'no warning for a target without focus');
});

test("Wit's End hides the graze option on its card", () => {
  kal.items.push(talent('wits-end'));
  registry.register(witsEnd);
  const right = { style: {} };
  const second = { style: {} };
  const html = {
    querySelectorAll: () => [right],
    querySelector: () => ({ children: [{ style: {} }, second] }),
  };
  registry.dispatch('renderChatMessage', [{ speakerActor: kal, itemSource: { system: { id: 'wits-end' } } }, html]);
  assert.equal(right.style.display, 'none');
  assert.equal(second.style.display, 'none');
  right.style = {};
  registry.dispatch('renderChatMessage', [{ speakerActor: kal, itemSource: { system: { id: 'strike' } } }, html]);
  assert.equal(right.style.display, undefined, 'other cards are left alone');
});

test("a marked Wit's End card makes the next damage skip deflect", async () => {
  kal.items.push(talent('wits-end'));
  registry.register(witsEnd);
  registry.register(ignoreDeflect);
  guard.deflect = 3;
  globalThis.canvas = { tokens: { controlled: [{ actor: guard }] } };
  const marked = card({ actorSource: kal, getFlag: (scope, key) => (key === 'ignoreDeflect' ? true : undefined) });
  const apply = { currentTarget: { dataset: { action: 'apply-damage', multiplier: '1' } } };
  registry.dispatch('messageInteract', [marked, apply]);
  const damage = { calculated: 6 };
  registry.dispatch('preApplyDamage', [guard, damage]);
  assert.equal(damage.calculated, 9, 'deflect 3 is given back');
  const again = { calculated: 6 };
  registry.dispatch('preApplyDamage', [guard, again]);
  assert.equal(again.calculated, 6, 'only the one application');
  // An unmarked card, or a heal press, changes nothing.
  registry.dispatch('messageInteract', [card({ actorSource: kal }), apply]);
  registry.dispatch('messageInteract', [marked, { currentTarget: { dataset: { action: 'apply-damage', multiplier: '-1' } } }]);
  const plain = { calculated: 6 };
  registry.dispatch('preApplyDamage', [guard, plain]);
  assert.equal(plain.calculated, 6);
  delete globalThis.canvas;
});

test("the Wit's End handler skips dice that are already there", async () => {
  const flagged = [];
  const message = {
    uuid: 'ChatMessage.m9',
    documentName: 'ChatMessage',
    damageRolls: [{ formula: '4d6 + 1' }],
    getFlag: () => undefined,
    canUserModify: () => true,
    async setFlag(scope, key, value) {
      flagged.push([key, value]);
    },
  };
  globalThis.fromUuid = async () => message;
  const out = await witsEndHandler.apply({ data: { messageUuid: 'ChatMessage.m9', dice: '4d6' } });
  assert.equal(out.added, false);
  assert.deepEqual(flagged.map(([key]) => key).filter((key) => key === 'ignoreDeflect'), ['ignoreDeflect']);
});
