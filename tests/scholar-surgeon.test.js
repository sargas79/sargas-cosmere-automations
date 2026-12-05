import { test, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { exhaustedPenalty, fieldMedicineDc, fieldMedicineHeal, healingExtra, isHealingCard, isRegrowthItem, targetNotLarger } from '../scripts/rules/scholar.js';
import { attackFacts, isUnarmedAttack } from '../scripts/rules/attacks.js';
import { clearFeatures } from '../scripts/core/feature-store.js';
import { registry } from '../scripts/core/registry.js';
import { anatomicalHandler, anatomicalInsight, appliedMedicine, extraHealing, fieldMedicine, fieldMedicineHandler, resuscitation, resuscitationHandler, swiftHealer } from '../scripts/features/talents/scholar/surgeon.js';
import { applyCostMods } from '../scripts/rules/consumption.js';
import { giveStatus, installWorld, worldActor } from './helpers/envoy.js';
import { uninstallGame } from './helpers/talents.js';

test('Field Medicine heals the recovery die, plus Medicine ranks on a success, plus what the healing talents add', () => {
  assert.equal(fieldMedicineHeal({ die: 4, ranks: 3, extra: 0, success: true }), 7);
  assert.equal(fieldMedicineHeal({ die: 4, ranks: 3, extra: 0, success: false }), 4);
  assert.equal(fieldMedicineHeal({ die: 4, ranks: 3, extra: 5, success: false }), 9);
  assert.equal(fieldMedicineHeal({ die: -1, ranks: 0, extra: 0, success: true }), 0);
});

test('Field Medicine has DC 15, and 5 more per injury past the first only for a resuscitation', () => {
  assert.equal(fieldMedicineDc({}), 15);
  assert.equal(fieldMedicineDc({ injuries: 3 }), 15);
  assert.equal(fieldMedicineDc({ resuscitation: true, injuries: 3 }), 25);
  assert.equal(fieldMedicineDc({ resuscitation: true, injuries: 1 }), 15);
  assert.equal(fieldMedicineDc({ resuscitation: true, injuries: 0 }), 15);
});

test('the healing talents add Lore ranks, Medicine ranks, or both', () => {
  assert.equal(healingExtra({ appliedMedicine: true, swiftHealer: false, loreRanks: 3, medicineRanks: 2 }), 3);
  assert.equal(healingExtra({ appliedMedicine: false, swiftHealer: true, loreRanks: 3, medicineRanks: 2 }), 2);
  assert.equal(healingExtra({ appliedMedicine: true, swiftHealer: true, loreRanks: 3, medicineRanks: 2 }), 5);
  assert.equal(healingExtra({ appliedMedicine: false, swiftHealer: false, loreRanks: 3, medicineRanks: 2 }), 0);
});

test('heal cards, Regrowth items, sizes and the Exhausted penalty', () => {
  assert.equal(isHealingCard([{ damageType: 'heal' }]), true);
  assert.equal(isHealingCard([{ damageType: 'keen' }]), false);
  assert.equal(isHealingCard(undefined), false);
  assert.equal(isRegrowthItem({ id: 'regrowth' }), true);
  assert.equal(isRegrowthItem({ id: 'extended-regrowth' }), true);
  assert.equal(isRegrowthItem({ id: 'x', power: 'prg' }), true);
  assert.equal(isRegrowthItem({ id: 'field-medicine' }), false);
  assert.equal(targetNotLarger('medium', 'small'), true);
  assert.equal(targetNotLarger('medium', 'medium'), true);
  assert.equal(targetNotLarger('medium', 'large'), false);
  assert.equal(targetNotLarger(undefined, 'huge'), true);
  assert.equal(exhaustedPenalty(1), 1);
  assert.equal(exhaustedPenalty(3), 2);
  assert.equal(exhaustedPenalty(0), 0);
});

test('unarmed attacks are the unarmed strike, the talents that make one, and Strikes with the Unarmed weapon', () => {
  assert.equal(isUnarmedAttack(attackFacts({ type: 'action', system: { id: 'unarmed-attack' } })), true);
  assert.equal(isUnarmedAttack(attackFacts({ type: 'action', isStrikeAction: true, system: { id: 'strike' }, parent: { type: 'weapon', system: { id: 'unarmed' } } })), true);
  assert.equal(isUnarmedAttack(attackFacts({ type: 'action', isStrikeAction: true, system: { id: 'strike' }, parent: { type: 'weapon', system: { id: 'longsword' } } })), false);
  assert.equal(isUnarmedAttack(null), false);
});

const token = (x, disposition = 1) => ({ center: { x, y: 0 }, document: { disposition } });

let medic;
let patient;
let enemy;
let prompts;
let casts;

beforeEach(() => {
  clearFeatures();
  medic = worldActor({ uuid: 'Actor.medic', name: 'Medic', talents: ['field-medicine', 'swift-healer', 'applied-medicine', 'resuscitation', 'anatomical-insight'], tokens: [token(0)], system: { size: 'medium', skills: { med: { rank: 3 }, lor: { rank: 2 } }, resources: { foc: { value: 5, max: { value: 8 } } } } });
  patient = worldActor({ uuid: 'Actor.patient', name: 'Patient', tokens: [token(2)], system: { size: 'medium', recovery: { die: { value: 'd6' } }, resources: { hea: { value: 1 }, foc: { value: 1, max: { value: 4 } } } } });
  enemy = worldActor({ uuid: 'Actor.enemy', name: 'Enemy', type: 'adversary', tokens: [token(1, -1)], system: { size: 'large' } });
  installWorld([medic, patient, enemy]);
  globalThis.CONFIG.statusEffects.push({ id: 'exhausted', name: 'exhausted', img: '', system: { isStackable: true } });
  prompts = [];
  casts = [];
  globalThis.Roll = { create: (formula) => ({ formula, total: 4, evaluate: async () => {}, toMessage: async () => casts.push(formula) }) };
  globalThis.ChatMessage = { getSpeaker: () => ({}), create: async () => {} };
  registry.setContextBinder((ctx) => {
    ctx.prompt = (options) => prompts.push({ ...options, featureId: ctx.feature.id });
  });
  for (const feature of [fieldMedicine, swiftHealer, appliedMedicine, resuscitation, anatomicalInsight]) registry.register(feature);
});
afterEach(() => {
  clearFeatures();
  registry.setContextBinder(() => {});
  delete globalThis.Roll;
  delete globalThis.ChatMessage;
  uninstallGame();
});

const fieldItem = { system: { id: 'field-medicine' } };
const target = (...actors) => (globalThis.game.user.targets = new Set(actors.map((actor) => ({ actor }))));

test('Field Medicine heals the target with the die plus ranks and both healing talents, only the die on a failure', async () => {
  assert.equal(extraHealing(medic), 5);
  const out = await fieldMedicineHandler.apply({ actor: medic, data: { targetUuid: 'Actor.patient', success: true } });
  assert.deepEqual(out, { amount: 4 + 3 + 5 });
  assert.deepEqual(casts, ['d6']);
  assert.deepEqual(patient.healed, [{ amount: 12, type: 'heal' }]);
  const miss = await fieldMedicineHandler.apply({ actor: medic, data: { targetUuid: 'Actor.patient', success: false } });
  assert.equal(miss.amount, 9);
});

test('Field Medicine says no when the patient has no recovery die', async () => {
  await assert.rejects(() => fieldMedicineHandler.apply({ actor: medic, data: { targetUuid: 'Actor.enemy', success: true } }), /NoDie/);
});

test('after the Field Medicine test a card offers the heal, success judged against DC 15 and a self-treatment gets a disadvantage', () => {
  target(patient);
  registry.dispatch('itemRolled', [{ total: 16 }, fieldItem, { actor: medic }]);
  assert.equal(prompts[0].data.success, true);
  assert.equal(prompts[0].data.targetUuid, 'Actor.patient');
  registry.dispatch('itemRolled', [{ total: 14 }, fieldItem, { actor: medic }]);
  assert.equal(prompts[1].data.success, false);
  registry.dispatch('itemRolled', [{ total: 20 }, { system: { id: 'other' } }, { actor: medic }]);
  assert.equal(prompts.length, 2);
  const mods = (targets) => registry.collect('rollMods', medic, { item: fieldItem, targets }).map((m) => m.modifier.disadvantage);
  assert.deepEqual(mods([patient]), []);
  assert.deepEqual(mods([medic]), [true]);
});

test('Resuscitation raises the focus cost on an Unconscious target and offers to lift the condition after a good enough test', async () => {
  target(patient);
  const entries = () => [{ type: 'resource', resource: 'foc', value: { min: 1, max: 1, actual: 1 } }];
  const list = entries();
  assert.deepEqual(registry.collect('consumptionMods', medic, { item: fieldItem }), [], 'a conscious patient costs the usual 1');
  giveStatus(patient, 'unconscious');
  const mods = registry.collect('consumptionMods', medic, { item: fieldItem }).map((c) => c.modifier);
  assert.equal(mods.length, 1);
  applyCostMods(list, mods);
  assert.equal(list[0].value.min, 3);

  patient.items.push({ type: 'injury' }, { type: 'injury' });
  registry.dispatch('itemRolled', [{ total: 19 }, fieldItem, { actor: medic }]);
  assert.equal(prompts.filter((p) => p.featureId === 'talent.resuscitation').length, 0, 'two injuries raise the DC to 20');
  registry.dispatch('itemRolled', [{ total: 20 }, fieldItem, { actor: medic }]);
  const revive = prompts.find((p) => p.featureId === 'talent.resuscitation');
  assert.ok(revive);
  const out = await resuscitationHandler.apply({ data: revive.data });
  assert.equal(out.removed, 1);
  assert.equal(patient.statuses.has('unconscious'), false);
  await resuscitationHandler.undo({ data: revive.data });
  assert.equal(patient.statuses.has('unconscious'), true);
});

/* --- Anatomical Insight --- */

const unarmed = { type: 'action', system: { id: 'unarmed-attack' } };
const hit = (item, who = patient, id = 'a1') => ({ attacker: medic, target: who, outcome: 'hit', item, message: { id } });

test('an unarmed hit offers Exhausted for 1 focus, not for armed attacks, misses, larger targets or no focus', () => {
  registry.dispatch('attackResolved', [hit(unarmed)]);
  assert.equal(prompts.length, 1);
  assert.equal(prompts[0].data.targetUuid, 'Actor.patient');
  registry.dispatch('attackResolved', [hit(unarmed)]);
  registry.dispatch('attackResolved', [hit({ type: 'action', isStrikeAction: true, system: { id: 'strike' }, parent: { type: 'weapon', system: { id: 'longsword' } } }, patient, 'a2')]);
  registry.dispatch('attackResolved', [{ ...hit(unarmed, patient, 'a3'), outcome: 'miss' }]);
  registry.dispatch('attackResolved', [hit(unarmed, enemy, 'a4')]);
  medic.system.resources.foc.value = 0;
  registry.dispatch('attackResolved', [hit(unarmed, patient, 'a5')]);
  assert.equal(prompts.length, 1);
});

test('the Anatomical Insight card pays focus and applies Exhausted with the penalty from the Medicine ranks; undo reverses it', async () => {
  medic.system.skills.med.rank = 2;
  const out = await anatomicalHandler.apply({ actor: medic, data: { targetUuid: 'Actor.patient' } });
  assert.deepEqual(out, { penalty: 1 });
  assert.equal(medic.system.resources.foc.value, 4);
  assert.equal(patient.statuses.has('exhausted'), true);
  giveStatus(patient, 'exhausted'); // the fake world keeps no effect for a status toggled on; Foundry does
  await anatomicalHandler.undo({ actor: medic, data: { targetUuid: 'Actor.patient' }, undoData: out });
  assert.equal(patient.statuses.has('exhausted'), false);
  assert.equal(medic.system.resources.foc.value, 5);
  medic.system.skills.med.rank = 0;
  await assert.rejects(() => anatomicalHandler.apply({ actor: medic, data: { targetUuid: 'Actor.patient' } }), /NoRanks/);
});

/* --- Healing riders on cards --- */

function healCard(extra = {}) {
  const message = {
    id: 'h1',
    uuid: 'ChatMessage.h1',
    documentName: 'ChatMessage',
    isAuthor: true,
    speakerActor: medic,
    itemSource: { actor: medic, system: { id: 'mending-touch' } },
    damageRolls: [{ damageType: 'heal' }],
    getFlag: () => undefined,
    ...extra,
  };
  return message;
}

test('a heal card from the character\'s own item gets an offer from each healing talent; Recover, others\' items and non-heals do not', () => {
  registry.dispatch('renderChatMessage', [healCard(), {}]);
  assert.deepEqual(prompts.map((p) => p.featureId).sort(), ['talent.applied-medicine', 'talent.swift-healer']);
  assert.deepEqual(prompts.map((p) => p.data.amount).sort(), [2, 3]);
  prompts.length = 0;
  registry.dispatch('renderChatMessage', [healCard({ id: 'h2', itemSource: { actor: medic, system: { id: 'recover' } } }), {}]);
  registry.dispatch('renderChatMessage', [healCard({ id: 'h3', itemSource: { actor: patient, system: { id: 'x' } } }), {}]);
  registry.dispatch('renderChatMessage', [healCard({ id: 'h4', damageRolls: [{ damageType: 'keen' }] }), {}]);
  registry.dispatch('renderChatMessage', [healCard({ id: 'h5', isAuthor: false }), {}]);
  registry.dispatch('renderChatMessage', [healCard({ id: 'h1' }), {}]);
  assert.equal(prompts.length, 0, 'once per card');
});

test('with sargas-cosmere-infusion active, a Regrowth heal gets no rider, another heal still does', () => {
  globalThis.game.modules = { get: (id) => (id === 'sargas-cosmere-infusion' ? { active: true } : null) };
  registry.dispatch('renderChatMessage', [healCard({ id: 'r1', itemSource: { actor: medic, system: { id: 'regrowth', power: 'prg' } } }), {}]);
  assert.equal(prompts.length, 0);
  registry.dispatch('renderChatMessage', [healCard({ id: 'r2' }), {}]);
  assert.equal(prompts.length, 2);
  globalThis.game.modules = { get: () => null };
  registry.dispatch('renderChatMessage', [healCard({ id: 'r3', itemSource: { actor: medic, system: { id: 'regrowth', power: 'prg' } } }), {}]);
  assert.equal(prompts.length, 4, 'without the infusion module Regrowth counts as any heal');
});
