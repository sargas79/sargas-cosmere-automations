// @ts-check
/**
 * Surgeon specialty talents (Handbook pp. 112-113) that the module automates.
 *
 * - Applied Medicine and Swift Healer: when a heal card made by the character's own item is drawn (not Recover, not a Regrowth heal
 *   while sargas-cosmere-infusion is active), a rider adds Lore or Medicine ranks to its heal roll (core/damage-riders.js). Both talents
 *   also add their ranks to the health Field Medicine restores. The healing riders are added once per card, one after the other.
 * - Field Medicine: after the action's Medicine test, a card rolls the target's recovery die and heals it, plus Medicine ranks on a success
 *   (DC 15). The target is the targeted character, or the character themselves with no target (and then the test has a disadvantage).
 * - Resuscitation: Field Medicine on an Unconscious target costs 3 focus instead of 1 (the consume dialog, core/consumption.js), the DC
 *   rises 5 per injury past the first, and a success offers to lift Unconscious.
 * - Anatomical Insight: after a hit with an unarmed attack on a target of the same size or smaller, offers Exhausted on the target for
 *   1 focus, with a penalty of half the Medicine ranks (rounded up).
 *
 * Collected is shared with the Agent path (talents/agent/spy.js); Emotional Intelligence is part of Erudition (scholar/erudition.js); Ongoing
 * Care is manual (see the README).
 */
import { COMPAT } from '../../../constants.js';
import { applyCondition, removeCondition } from '../../../core/conditions.js';
import { addDamageRider, hasRider } from '../../../core/damage-riders.js';
import { adjustStatusStacks } from '../../../core/effects.js';
import { isModuleActive } from '../../../core/env.js';
import { currentFocus, refundFocus, spendFocus } from '../../../core/focus.js';
import { registerPromptHandler } from '../../../core/prompt.js';
import { rollRecoveryDie } from '../../../core/recovery.js';
import { run as relayRun } from '../../../core/relay.js';
import { matchFor } from '../../../data/handbook-ids.js';
import { attackFacts, isUnarmedAttack } from '../../../rules/attacks.js';
import { canAfford } from '../../../rules/focus.js';
import { FOCUS, exhaustedPenalty, fieldMedicineDc, fieldMedicineHeal, healingExtra, isHealingCard, isRegrowthItem, targetNotLarger } from '../../../rules/scholar.js';
import { firstTime } from '../../../rules/stances.js';
import { hasActiveTalent, t } from '../shared.js';
import { isMine, skillRank, targetedActors } from './common.js';

/** Cards already offered a healing rider, and results already answered. @type {Set<string>} */
const offered = new Set();

/** @param {any} item @param {string} key */
const isTalentItem = (item, key) => item?.system?.id === matchFor(key).id;

/** Health the character's healing talents add to one act of healing. @param {any} actor */
export function extraHealing(actor) {
  return healingExtra({
    appliedMedicine: hasActiveTalent(actor, 'talent.applied-medicine'),
    swiftHealer: hasActiveTalent(actor, 'talent.swift-healer'),
    loreRanks: skillRank(actor, 'lor'),
    medicineRanks: skillRank(actor, 'med'),
  });
}

/* --- Applied Medicine and Swift Healer: riders on heal cards --- */

/** Riders go onto a card one at a time, so two talents never edit the same roll together. @type {Promise<unknown>} */
let riderChain = Promise.resolve();

/** @param {string} id @param {string} labelKey */
function riderHandler(id, labelKey) {
  return {
    async apply({ data }) {
      const run = async () => {
        const message = await fromUuid(data.messageUuid);
        if (!message?.damageRolls?.length) throw new Error('the card has no heal roll');
        if (hasRider(message, id)) return {};
        const result = await addDamageRider(message, { id, label: t(labelKey), amount: data.amount });
        if (!result.ok) throw new Error(result.error ?? 'could not add the health');
        return { amount: data.amount };
      };
      const next = riderChain.then(run, run);
      riderChain = next.catch(() => {});
      return next;
    },
  };
}

registerPromptHandler('talent.applied-medicine.add', riderHandler('applied-medicine', 'SARGAS_CA.Talents.AppliedMedicine.Label'));
registerPromptHandler('talent.swift-healer.add', riderHandler('swift-healer', 'SARGAS_CA.Talents.SwiftHealer.Label'));

/**
 * Offers a healing talent's rider on a heal card the character just made.
 * @param {any} ctx
 * @param {{ id: string, skillId: string, title: string, summary: string, handler: string }} spec
 */
function offerHealingRider(ctx, { id, skillId, title, summary, handler }) {
  const message = ctx.message;
  if (!isMine(message) || !isHealingCard(message.damageRolls) || hasRider(message, id)) return;
  const item = message.itemSource;
  if (!item || item.actor?.uuid !== ctx.actor.uuid || isTalentItem(item, 'action.recover') || isTalentItem(item, 'talent.field-medicine')) return;
  if (isModuleActive(COMPAT.infusionId) && isRegrowthItem({ id: item.system?.id, power: item.system?.power })) return;
  const amount = skillRank(ctx.actor, skillId);
  if (amount < 1 || !firstTime(offered, { messageId: message.id, targetUuid: '', stanceId: id })) return;
  void ctx.prompt({ title: t(title, { name: ctx.actor.name }), summary: t(summary, { amount }), handler, data: { messageUuid: message.uuid, amount } });
}

/** @type {import('../../../rules/feature-descriptor.js').FeatureDescriptor} */
export const appliedMedicine = {
  id: 'talent.applied-medicine',
  group: 'talents.scholar',
  match: matchFor('talent.applied-medicine'),
  defaultMode: 'auto',
  hooks: {
    renderChatMessage: (ctx) => offerHealingRider(ctx, { id: 'applied-medicine', skillId: 'lor', title: 'SARGAS_CA.Talents.AppliedMedicine.Title', summary: 'SARGAS_CA.Talents.AppliedMedicine.Summary', handler: 'talent.applied-medicine.add' }),
  },
};

/** @type {import('../../../rules/feature-descriptor.js').FeatureDescriptor} */
export const swiftHealer = {
  id: 'talent.swift-healer',
  group: 'talents.scholar',
  match: matchFor('talent.swift-healer'),
  defaultMode: 'auto',
  hooks: {
    renderChatMessage: (ctx) => offerHealingRider(ctx, { id: 'swift-healer', skillId: 'med', title: 'SARGAS_CA.Talents.SwiftHealer.Title', summary: 'SARGAS_CA.Talents.SwiftHealer.Summary', handler: 'talent.swift-healer.add' }),
  },
};

/* --- Field Medicine --- */

/** The character treated: the targeted one, or the healer themselves. @param {any} actor */
const patientOf = (actor) => targetedActors()[0] ?? actor;

/** Injuries on an actor. @param {any} actor */
const injuriesOf = (actor) => Array.from(actor?.items ?? []).filter((/** @type {any} */ item) => item?.type === 'injury').length;

/** Prompt handler of `talent.field-medicine.heal`: rolls the patient's recovery die and restores health. */
export const fieldMedicineHandler = {
  async apply({ actor, data }) {
    const patient = (await fromUuid(data.targetUuid)) ?? actor;
    const rolled = await rollRecoveryDie(patient, { flavor: t('SARGAS_CA.Talents.FieldMedicine.Flavor', { name: patient.name, medic: actor.name }) });
    if (!rolled) throw new Error(t('SARGAS_CA.Talents.FieldMedicine.NoDie', { name: patient.name }));
    const amount = fieldMedicineHeal({ die: rolled.total, ranks: skillRank(actor, 'med'), extra: extraHealing(actor), success: !!data.success });
    if (amount < 1) return { amount: 0 };
    const result = await relayRun('applyDamage', { actorUuid: patient.uuid, instances: [{ amount, type: 'heal' }], chatMessage: false });
    if (!result.ok) throw new Error(result.error ?? 'could not heal');
    return { amount };
  },
};

registerPromptHandler('talent.field-medicine.heal', fieldMedicineHandler);

/** @type {import('../../../rules/feature-descriptor.js').FeatureDescriptor} */
export const fieldMedicine = {
  id: 'talent.field-medicine',
  group: 'talents.scholar',
  match: matchFor('talent.field-medicine'),
  defaultMode: 'prompt',
  rollMods(ctx) {
    if (!isTalentItem(ctx.item, 'talent.field-medicine') || !(ctx.targets ?? []).some((/** @type {any} */ target) => target.uuid === ctx.actor.uuid)) return null;
    return { disadvantage: true, label: t('SARGAS_CA.Talents.FieldMedicine.RollLabel') };
  },
  hooks: {
    itemRolled(ctx) {
      const total = Number(ctx.roll?.total);
      if (!isTalentItem(ctx.item, 'talent.field-medicine') || !Number.isFinite(total)) return;
      const patient = patientOf(ctx.actor);
      const dc = fieldMedicineDc({ resuscitation: hasActiveTalent(ctx.actor, 'talent.resuscitation') && !!patient.statuses?.has('unconscious'), injuries: injuriesOf(patient) });
      const success = total >= dc;
      void ctx.prompt({
        title: t('SARGAS_CA.Talents.FieldMedicine.Title', { name: ctx.actor.name, patient: patient.name }),
        summary: t(success ? 'SARGAS_CA.Talents.FieldMedicine.SummarySuccess' : 'SARGAS_CA.Talents.FieldMedicine.SummaryFailure', { total, dc, patient: patient.name, ranks: skillRank(ctx.actor, 'med') }),
        handler: 'talent.field-medicine.heal',
        data: { targetUuid: patient.uuid, success },
      });
    },
  },
};

/* --- Resuscitation --- */

/** Prompt handler of `talent.resuscitation.revive`: lifts Unconscious. */
export const resuscitationHandler = {
  async apply({ data }) {
    const patient = await fromUuid(data.targetUuid);
    if (!patient) throw new Error('the target is gone');
    const removed = await removeCondition(patient, 'unconscious');
    return { removed };
  },
  async undo({ data }) {
    const patient = await fromUuid(data.targetUuid);
    if (patient) await applyCondition(patient, 'unconscious');
  },
};

registerPromptHandler('talent.resuscitation.revive', resuscitationHandler);

/** @type {import('../../../rules/feature-descriptor.js').FeatureDescriptor} */
export const resuscitation = {
  id: 'talent.resuscitation',
  group: 'talents.scholar',
  match: matchFor('talent.resuscitation'),
  defaultMode: 'prompt',
  consumptionMods(ctx) {
    if (!isTalentItem(ctx.item, 'talent.field-medicine') || !patientOf(ctx.actor).statuses?.has('unconscious')) return null;
    return { resource: 'foc', delta: FOCUS.resuscitation - FOCUS.fieldMedicine, label: t('SARGAS_CA.Talents.Resuscitation.CostLabel') };
  },
  hooks: {
    itemRolled(ctx) {
      const total = Number(ctx.roll?.total);
      const patient = patientOf(ctx.actor);
      if (!isTalentItem(ctx.item, 'talent.field-medicine') || !Number.isFinite(total) || !patient.statuses?.has('unconscious')) return;
      if (total < fieldMedicineDc({ resuscitation: true, injuries: injuriesOf(patient) })) return;
      void ctx.prompt({
        title: t('SARGAS_CA.Talents.Resuscitation.Title', { name: ctx.actor.name, patient: patient.name }),
        summary: t('SARGAS_CA.Talents.Resuscitation.Summary', { patient: patient.name }),
        handler: 'talent.resuscitation.revive',
        data: { targetUuid: patient.uuid },
      });
    },
  },
};

/* --- Anatomical Insight --- */

/** Prompt handler of `talent.anatomical-insight.exhaust`. */
export const anatomicalHandler = {
  async apply({ actor, data }) {
    const target = await fromUuid(data.targetUuid);
    if (!target) throw new Error('the target is gone');
    const penalty = exhaustedPenalty(skillRank(actor, 'med'));
    if (penalty < 1) throw new Error(t('SARGAS_CA.Talents.AnatomicalInsight.NoRanks', { name: actor.name }));
    if (!(await spendFocus(actor, FOCUS.anatomicalInsight))) throw new Error(t('SARGAS_CA.Talents.AnatomicalInsight.NoFocus', { name: actor.name, cost: FOCUS.anatomicalInsight }));
    const result = await applyCondition(target, 'exhausted', { data: { penalty } });
    if (!result.ok) {
      await refundFocus(actor, FOCUS.anatomicalInsight);
      throw new Error(result.error ?? 'could not apply Exhausted');
    }
    return { penalty };
  },
  async undo({ actor, data, undoData }) {
    const target = await fromUuid(data.targetUuid);
    if (target && undoData?.penalty) await adjustStatusStacks(target, 'exhausted', -undoData.penalty);
    await refundFocus(actor, FOCUS.anatomicalInsight);
  },
};

registerPromptHandler('talent.anatomical-insight.exhaust', anatomicalHandler);

/** @type {import('../../../rules/feature-descriptor.js').FeatureDescriptor} */
export const anatomicalInsight = {
  id: 'talent.anatomical-insight',
  group: 'talents.scholar',
  match: matchFor('talent.anatomical-insight'),
  defaultMode: 'prompt',
  hooks: {
    attackResolved(ctx) {
      if (ctx.outcome !== 'hit' || !isUnarmedAttack(attackFacts(ctx.item))) return;
      const penalty = exhaustedPenalty(skillRank(ctx.actor, 'med'));
      if (penalty < 1 || !canAfford(currentFocus(ctx.actor), FOCUS.anatomicalInsight)) return;
      if (!targetNotLarger(ctx.actor.system?.size, ctx.target?.system?.size)) return;
      if (!firstTime(offered, { messageId: ctx.message?.id, targetUuid: ctx.target?.uuid, stanceId: 'anatomical-insight' })) return;
      void ctx.prompt({
        title: t('SARGAS_CA.Talents.AnatomicalInsight.Title', { name: ctx.actor.name, target: ctx.target?.name ?? '' }),
        summary: t('SARGAS_CA.Talents.AnatomicalInsight.Summary', { target: ctx.target?.name ?? '', penalty, cost: FOCUS.anatomicalInsight }),
        handler: 'talent.anatomical-insight.exhaust',
        data: { targetUuid: ctx.target?.uuid },
      });
    },
  },
};
