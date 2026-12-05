// @ts-check
/**
 * Division talents (Handbook pp. 220-222) that the module automates. The surge action is rolled by the Handbook and sargas-cosmere-infusion
 * tracks any infusion it creates; Gout of Flame, Inescapable Spark, Spark Sending and Unleashed Entropy are manual (see the README). The Division
 * attack tests the target's Spiritual defense (`division` and `division-attack` are in the list of rules/attack-outcome.js).
 *
 * - Bodily Decay: after a Division hit, offers to roll an injury on the target (the system's own injury roll on that character).
 * - Devastating Division: a Division hit adds one more die of the damage die's size (unless the formula already has it).
 * - Eroding Escape: using the talent asks which Restrained or Immobilized effects on the targeted character (or the user) to end, one per
 *   Investiture spent. Effects that only add a disadvantage to physical tests are ended by hand.
 * - Igniting Division: after a Division hit, offers to spend Investiture to set the target alight for that many rounds, as an Afflicted
 *   instance dealing energy damage equal to the Division modifier each turn. The burning area, its spread, the Division test it may need
 *   and the opposed test that puts the fire out are left to the table.
 */
import { removeCondition } from '../../../core/conditions.js';
import { addExtraDie } from '../../../core/damage-riders.js';
import { askNumber, askPick } from '../../../core/dialogs.js';
import { chargeUnlessConsumed, currentInvestiture, refundInvestiture, useRecord } from '../../../core/investiture.js';
import { applyOngoingDamage } from '../../../core/ongoing-damage.js';
import { registerPromptHandler } from '../../../core/prompt.js';
import { run as relayRun } from '../../../core/relay.js';
import { surgeModifier } from '../../../core/surges.js';
import { matchFor } from '../../../data/handbook-ids.js';
import { DIVISION_BASE_DICE, ERODING_STATUSES, erodingLimit, isDivisionAction, isDivisionItem, itemFacts } from '../../../rules/dustbringer.js';
import { firstTime } from '../../../rules/stances.js';
import { targetedActors } from '../../talents/shared.js';
import { answerKey, isTalentItem, t } from '../../talents/warrior/common.js';

/** Results already answered. @type {Set<string>} */
const answered = new Set();

/* --- Bodily Decay --- */

/** Prompt handler of `talent.dvs.bodily-decay.injure`. */
export const bodilyDecayHandler = {
  async apply({ data }) {
    const target = await fromUuid(data.targetUuid);
    if (typeof target?.rollInjury !== 'function') throw new Error('the target cannot roll an injury');
    await target.rollInjury();
    return {};
  },
};

registerPromptHandler('talent.dvs.bodily-decay.injure', bodilyDecayHandler);

/** @type {import('../../../rules/feature-descriptor.js').FeatureDescriptor} */
export const bodilyDecay = {
  id: 'talent.dvs.bodily-decay',
  group: 'surges.division',
  match: matchFor('talent.dvs.bodily-decay'),
  defaultMode: 'prompt',
  hooks: {
    attackResolved(ctx) {
      if (ctx.outcome !== 'hit' || !isDivisionAction(itemFacts(ctx.item)) || !ctx.target?.uuid || !firstTime(answered, answerKey(ctx, 'bodily-decay', true))) return;
      void ctx.prompt({
        title: t('SARGAS_CA.Talents.BodilyDecay.Title', { name: ctx.actor.name, target: ctx.target.name }),
        summary: t('SARGAS_CA.Talents.BodilyDecay.Summary', { target: ctx.target.name }),
        handler: 'talent.dvs.bodily-decay.injure',
        data: { targetUuid: ctx.target.uuid, use: useRecord(ctx.item, undefined) },
      });
    },
  },
};

/* --- Devastating Division --- */

/** Prompt handler of `talent.dvs.devastating-division.add`. */
export const devastatingHandler = {
  async apply({ data }) {
    const message = await fromUuid(data.messageUuid);
    if (!message?.damageRolls?.length) throw new Error('the card has no damage');
    const result = await addExtraDie(message, { id: 'devastating-division', label: t('SARGAS_CA.Talents.DevastatingDivision.Label'), baseCount: data.baseCount ?? undefined });
    if (!result.ok) throw new Error(result.error ?? 'could not add the damage');
    return {};
  },
};

registerPromptHandler('talent.dvs.devastating-division.add', devastatingHandler);

/** @type {import('../../../rules/feature-descriptor.js').FeatureDescriptor} */
export const devastatingDivision = {
  id: 'talent.dvs.devastating-division',
  group: 'surges.division',
  match: matchFor('talent.dvs.devastating-division'),
  defaultMode: 'auto',
  hooks: {
    attackResolved(ctx) {
      const facts = itemFacts(ctx.item);
      if (ctx.outcome !== 'hit' || !isDivisionItem(facts) || !ctx.message?.damageRolls?.length || !firstTime(answered, answerKey(ctx, 'devastating-division'))) return;
      void ctx.prompt({
        title: t('SARGAS_CA.Talents.DevastatingDivision.Title', { name: ctx.actor.name }),
        summary: t('SARGAS_CA.Talents.DevastatingDivision.Summary'),
        handler: 'talent.dvs.devastating-division.add',
        data: { messageUuid: ctx.message.uuid, baseCount: isDivisionAction(facts) ? DIVISION_BASE_DICE : null },
      });
    },
  },
};

/* --- Eroding Escape --- */

/**
 * The effects on a character that Eroding Escape can end.
 * @param {any} actor
 * @returns {Array<{ uuid: string, name: string }>}
 */
export function erodibleEffects(actor) {
  return Array.from(actor?.effects ?? [])
    .filter((/** @type {any} */ effect) => !effect.disabled && ERODING_STATUSES.some((status) => effect.statuses?.has(status)))
    .map((/** @type {any} */ effect) => ({ uuid: effect.uuid, name: effect.name ?? effect.uuid }));
}

/** Prompt handler of `talent.dvs.eroding-escape.free`. */
export const erodingHandler = {
  async apply({ actor, data }) {
    const subject = targetedActors()[0] ?? actor;
    const effects = erodibleEffects(subject);
    if (effects.length === 0) throw new Error(t('SARGAS_CA.Talents.ErodingEscape.Nothing', { name: subject.name }));
    const limit = erodingLimit(currentInvestiture(actor), effects.length);
    if (limit < 1) throw new Error(t('SARGAS_CA.Talents.ErodingEscape.NoInvestiture', { name: actor.name }));
    const picked = await askPick({
      title: t('SARGAS_CA.Talents.ErodingEscape.PickTitle', { name: subject.name }),
      label: t('SARGAS_CA.Talents.ErodingEscape.PickLabel'),
      options: effects.map((effect) => ({ value: effect.uuid, label: effect.name })),
      max: limit,
    });
    if (!picked || picked.length === 0) throw new Error(t('SARGAS_CA.Talents.ErodingEscape.Cancelled'));
    const paid = await chargeUnlessConsumed(actor, null, data?.use, picked.length);
    if (!paid.ok) throw new Error(t('SARGAS_CA.Talents.ErodingEscape.NoInvestiture', { name: actor.name }));
    let failed = 0;
    for (const uuid of picked) if (!(await relayRun('deleteEffect', { effectUuid: uuid })).ok) failed++;
    if (failed > 0 && paid.charged > 0) await refundInvestiture(actor, Math.min(failed, paid.charged));
    return { freed: picked.length - failed };
  },
};

registerPromptHandler('talent.dvs.eroding-escape.free', erodingHandler);

/** @type {import('../../../rules/feature-descriptor.js').FeatureDescriptor} */
export const erodingEscape = {
  id: 'talent.dvs.eroding-escape',
  group: 'surges.division',
  match: matchFor('talent.dvs.eroding-escape'),
  defaultMode: 'prompt',
  hooks: {
    useItem(ctx) {
      if (!isTalentItem(ctx.item, 'talent.dvs.eroding-escape') || ctx.item?.actor?.uuid !== ctx.actor.uuid) return;
      void ctx.prompt({
        title: t('SARGAS_CA.Talents.ErodingEscape.Title', { name: ctx.actor.name }),
        summary: t('SARGAS_CA.Talents.ErodingEscape.Summary'),
        handler: 'talent.dvs.eroding-escape.free',
        data: { use: useRecord(ctx.item, ctx.options) },
      });
    },
  },
};

/* --- Igniting Division --- */

/** Prompt handler of `talent.dvs.igniting-division.ignite`. */
export const ignitingHandler = {
  async apply({ actor, data }) {
    const target = await fromUuid(data.targetUuid);
    if (!target) throw new Error('the target is gone');
    const have = currentInvestiture(actor);
    if (have < 1) throw new Error(t('SARGAS_CA.Talents.IgnitingDivision.NoInvestiture', { name: actor.name }));
    const rounds = await askNumber({ title: t('SARGAS_CA.Talents.IgnitingDivision.AskTitle'), label: t('SARGAS_CA.Talents.IgnitingDivision.AskLabel'), value: 1, min: 1, max: have });
    if (rounds === null) throw new Error(t('SARGAS_CA.Talents.IgnitingDivision.Cancelled'));
    const paid = await chargeUnlessConsumed(actor, null, data?.use, rounds);
    if (!paid.ok) throw new Error(t('SARGAS_CA.Talents.IgnitingDivision.NoInvestiture', { name: actor.name }));
    const amount = Math.max(1, surgeModifier(actor, 'dvs'));
    const before = new Set(Array.from(target.effects ?? []).map((/** @type {any} */ effect) => effect.uuid));
    const result = await applyOngoingDamage(target, { amount, type: 'energy', rounds });
    if (!result.ok) {
      await refundInvestiture(actor, paid.charged);
      throw new Error(result.error ?? 'could not set the target alight');
    }
    const created = Array.from(target.effects ?? []).find((/** @type {any} */ effect) => !before.has(effect.uuid));
    return { rounds, charged: paid.charged, effectUuid: created?.uuid ?? null };
  },
  async undo({ actor, data, undoData }) {
    if (undoData?.effectUuid) await relayRun('deleteEffect', { effectUuid: undoData.effectUuid });
    else {
      const target = await fromUuid(data.targetUuid);
      if (target) await removeCondition(target, 'afflicted');
    }
    if (undoData?.charged > 0) await refundInvestiture(actor, undoData.charged);
  },
};

registerPromptHandler('talent.dvs.igniting-division.ignite', ignitingHandler);

/** @type {import('../../../rules/feature-descriptor.js').FeatureDescriptor} */
export const ignitingDivision = {
  id: 'talent.dvs.igniting-division',
  group: 'surges.division',
  match: matchFor('talent.dvs.igniting-division'),
  defaultMode: 'prompt',
  hooks: {
    attackResolved(ctx) {
      if (ctx.outcome === 'miss' || !isDivisionAction(itemFacts(ctx.item)) || !ctx.target?.uuid || currentInvestiture(ctx.actor) < 1) return;
      if (!firstTime(answered, answerKey(ctx, 'igniting-division', true))) return;
      void ctx.prompt({
        title: t('SARGAS_CA.Talents.IgnitingDivision.Title', { name: ctx.actor.name, target: ctx.target.name }),
        summary: t('SARGAS_CA.Talents.IgnitingDivision.Summary', { target: ctx.target.name, amount: Math.max(1, surgeModifier(ctx.actor, 'dvs')) }),
        handler: 'talent.dvs.igniting-division.ignite',
        data: { targetUuid: ctx.target.uuid },
      });
    },
  },
};
