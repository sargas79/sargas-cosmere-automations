// @ts-check
/**
 * Progression talents (Handbook pp. 229-230) that the module automates. The surge action itself is rolled by the Handbook and
 * sargas-cosmere-infusion tracks any infusion it creates; Extended Regrowth is an infusion feature and Explosive Growth, Font of Life and
 * Overgrowth are manual (see the README).
 *
 * - From the Brink: using the talent offers to pay Investiture and bring the targeted character back Unconscious with 0 health.
 *   Whether they died within the last minute and are willing is the table's call.
 * - Injury Regrowth: using the talent offers to pay Investiture and heal an injury of the targeted character (or the user): a
 *   temporary one for 2, a permanent one for 3. The same payment Wound Regeneration makes, here for someone else.
 * - Reliable Progression: dice that follow the Progression ranks (the surge talents' damage and healing, and Swift Regeneration)
 *   read as the ranks when they roll lower. Applied to the roll before its card is drawn. Healing the character's Regrowth gives to
 *   others belongs to sargas-cosmere-infusion.
 * - Swift Regeneration: Regenerate rolls the Progression die plus the Progression modifier when that heals more than the Handbook
 *   action's own formula, and the character's injury rolls add the Progression modifier while they have Investiture. Allies infused with
 *   Regrowth belong to sargas-cosmere-infusion.
 */
import { raiseDice } from '../../../core/die-floor.js';
import { askChoice } from '../../../core/dialogs.js';
import { applyCondition } from '../../../core/conditions.js';
import { chargeUnlessConsumed, currentInvestiture, refundInvestiture, useRecord } from '../../../core/investiture.js';
import { listInjuries, removeInjury } from '../../../core/injuries.js';
import { registerPromptHandler } from '../../../core/prompt.js';
import { run as relayRun } from '../../../core/relay.js';
import { surgeModifier, surgeRank } from '../../../core/surges.js';
import { matchFor } from '../../../data/handbook-ids.js';
import { canAfford } from '../../../rules/focus.js';
import { DEATH_STATUSES, BRINK_COST, PROGRESSION, REVIVED_STATUS, isProgressionDiceItem, swiftFaces } from '../../../rules/edgedancer.js';
import { plainHealFacts, swiftHealFormula } from '../../../rules/die-floor.js';
import { PATHS } from '../../../rules/paths.js';
import { woundCost, WOUND_COST } from '../../../rules/radiant.js';
import { targetedActors } from '../../talents/shared.js';
import { isTalentItem, t } from '../../talents/warrior/common.js';

/** The mark on a roll that Swift Regeneration built, so Reliable Progression counts its die. */
const SWIFT_MARK = 'sargasProgressionDice';

/** The character a touch talent acts on: the one targeted (not the user), else the user. @param {any} actor */
const touchTarget = (actor) => targetedActors().find((other) => other.uuid !== actor.uuid) ?? actor;

/* --- From the Brink --- */

/** Prompt handler of `talent.prg.from-the-brink.revive`. */
export const brinkHandler = {
  async apply({ actor, data }) {
    const target = touchTarget(actor);
    if (target.uuid === actor.uuid) throw new Error(t('SARGAS_CA.Talents.FromTheBrink.NeedTarget'));
    const paid = await chargeUnlessConsumed(actor, null, data?.use, BRINK_COST);
    if (!paid.ok) throw new Error(t('SARGAS_CA.Talents.FromTheBrink.NoInvestiture', { name: actor.name, cost: BRINK_COST }));
    const marks = DEATH_STATUSES.filter((status) => target.statuses?.has(status));
    const healthBefore = Number(target.system?.resources?.hea?.value ?? 0);
    for (const status of marks) await relayRun('toggleStatus', { actorUuid: target.uuid, statusId: status, active: false });
    const wasUnconscious = !!target.statuses?.has(REVIVED_STATUS);
    const unconscious = await applyCondition(target, REVIVED_STATUS);
    const health = await relayRun('updateActor', { actorUuid: target.uuid, changes: { [PATHS.resourceValue('hea')]: 0 } });
    if (!unconscious.ok || !health.ok) {
      await refundInvestiture(actor, paid.charged);
      throw new Error(t('SARGAS_CA.Talents.FromTheBrink.Failed', { name: target.name }));
    }
    return { targetUuid: target.uuid, marks, healthBefore, wasUnconscious, charged: paid.charged };
  },
  async undo({ actor, undoData }) {
    const target = undoData?.targetUuid ? await fromUuid(undoData.targetUuid) : null;
    if (target) {
      for (const status of undoData.marks ?? []) await relayRun('toggleStatus', { actorUuid: target.uuid, statusId: status, active: true });
      if (!undoData.wasUnconscious) await relayRun('toggleStatus', { actorUuid: target.uuid, statusId: REVIVED_STATUS, active: false });
      await relayRun('updateActor', { actorUuid: target.uuid, changes: { [PATHS.resourceValue('hea')]: undoData.healthBefore ?? 0 } });
    }
    if (undoData?.charged > 0) await refundInvestiture(actor, undoData.charged);
  },
};

registerPromptHandler('talent.prg.from-the-brink.revive', brinkHandler);

/** @type {import('../../../rules/feature-descriptor.js').FeatureDescriptor} */
export const fromTheBrink = {
  id: 'talent.prg.from-the-brink',
  group: 'surges.progression',
  match: matchFor('talent.prg.from-the-brink'),
  defaultMode: 'prompt',
  hooks: {
    useItem(ctx) {
      if (!isTalentItem(ctx.item, 'talent.prg.from-the-brink') || ctx.item?.actor?.uuid !== ctx.actor.uuid) return;
      void ctx.prompt({
        title: t('SARGAS_CA.Talents.FromTheBrink.Title', { name: ctx.actor.name }),
        summary: t('SARGAS_CA.Talents.FromTheBrink.Summary', { cost: BRINK_COST }),
        handler: 'talent.prg.from-the-brink.revive',
        data: { use: useRecord(ctx.item, ctx.options) },
      });
    },
  },
};

/* --- Injury Regrowth --- */

/** The injuries of a character that the user can pay to heal right now, each with its Investiture cost. @param {any} payer @param {any} patient */
export function regrowable(payer, patient) {
  const have = currentInvestiture(payer);
  return listInjuries(patient).flatMap((injury) => {
    const cost = woundCost(injury.kind);
    return cost !== null && canAfford(have, cost) ? [{ injury, cost }] : [];
  });
}

/** Prompt handler of `talent.prg.injury-regrowth.heal`. */
export const injuryRegrowthHandler = {
  async apply({ actor, data }) {
    const patient = touchTarget(actor);
    const options = regrowable(actor, patient);
    if (options.length === 0) throw new Error(t('SARGAS_CA.Talents.InjuryRegrowth.Nothing', { name: patient.name }));
    const picked = await askChoice({
      title: t('SARGAS_CA.Talents.InjuryRegrowth.PickTitle', { name: patient.name }),
      label: t('SARGAS_CA.Talents.InjuryRegrowth.PickLabel'),
      options: options.map(({ injury, cost }) => ({ value: injury.uuid, label: t('SARGAS_CA.Talents.InjuryRegrowth.Option', { name: injury.name, cost }) })),
    });
    const choice = options.find(({ injury }) => injury.uuid === picked);
    if (!choice) throw new Error(t('SARGAS_CA.Talents.InjuryRegrowth.Cancelled'));
    const paid = await chargeUnlessConsumed(actor, null, data?.use, choice.cost);
    if (!paid.ok) throw new Error(t('SARGAS_CA.Talents.InjuryRegrowth.NoInvestiture', { name: actor.name, cost: choice.cost }));
    if (!(await removeInjury(choice.injury.item))) {
      await refundInvestiture(actor, paid.charged);
      throw new Error(t('SARGAS_CA.Talents.InjuryRegrowth.Failed'));
    }
    return { cost: choice.cost, charged: paid.charged, name: choice.injury.name };
  },
};

registerPromptHandler('talent.prg.injury-regrowth.heal', injuryRegrowthHandler);

/** @type {import('../../../rules/feature-descriptor.js').FeatureDescriptor} */
export const injuryRegrowth = {
  id: 'talent.prg.injury-regrowth',
  group: 'surges.progression',
  match: matchFor('talent.prg.injury-regrowth'),
  defaultMode: 'prompt',
  hooks: {
    useItem(ctx) {
      if (!isTalentItem(ctx.item, 'talent.prg.injury-regrowth') || ctx.item?.actor?.uuid !== ctx.actor.uuid) return;
      void ctx.prompt({
        title: t('SARGAS_CA.Talents.InjuryRegrowth.Title', { name: ctx.actor.name }),
        summary: t('SARGAS_CA.Talents.InjuryRegrowth.Summary', WOUND_COST),
        handler: 'talent.prg.injury-regrowth.heal',
        data: { use: useRecord(ctx.item, ctx.options) },
      });
    },
  },
};

/* --- Reliable Progression --- */

/**
 * Raises the Progression dice of a roll that was just evaluated to the character's Progression ranks. Exported for the tests.
 * @param {any} roll
 * @param {any} actor
 * @param {any} item The item the roll came from.
 * @returns {number} How many dice were raised.
 */
export function reliableDice(roll, actor, item) {
  const facts = { id: item?.system?.id, power: item?.system?.power };
  if (!roll || (!isProgressionDiceItem(facts) && !roll.options?.[SWIFT_MARK])) return 0;
  return raiseDice(roll, surgeRank(actor, PROGRESSION));
}

/** @type {import('../../../rules/feature-descriptor.js').FeatureDescriptor} */
export const reliableProgression = {
  id: 'talent.prg.reliable-progression',
  group: 'surges.progression',
  match: matchFor('talent.prg.reliable-progression'),
  defaultMode: 'auto',
  hooks: {
    damageRolled(ctx) {
      reliableDice(ctx.roll, ctx.actor, ctx.item);
    },
  },
};

/* --- Swift Regeneration --- */

/**
 * Swaps the Regenerate roll for the Swift Regeneration formula when that heals more. Exported for the tests.
 * @param {any} roll The roll before it is evaluated.
 * @param {any} actor
 * @returns {string | null} The formula now rolled, or null when the roll was left alone.
 */
export function swiftRegenerate(roll, actor) {
  const terms = Array.isArray(roll?.terms) ? roll.terms : [];
  const facts = plainHealFacts(terms.map((/** @type {any} */ term) => ({ faces: term.faces, number: term.number, operator: term.operator })));
  const formula = swiftHealFormula(facts, { faces: swiftFaces(surgeRank(actor, PROGRESSION)), modifier: surgeModifier(actor, PROGRESSION) });
  if (!formula) return null;
  roll.terms = new Roll(formula).terms;
  roll.resetFormula();
  roll.options = { ...(roll.options ?? {}), [SWIFT_MARK]: true };
  return formula;
}

/**
 * Adds the Progression modifier to an injury roll that has not been rolled yet. Exported for the tests.
 * @param {any} roll
 * @param {any} actor
 * @returns {number} The modifier added (0 when nothing was).
 */
export function swiftInjuryBonus(roll, actor) {
  const modifier = surgeModifier(actor, PROGRESSION);
  if (!roll || !modifier || currentInvestiture(actor) < 1) return 0;
  const { OperatorTerm, NumericTerm } = foundry.dice.terms;
  roll.terms.push(new OperatorTerm({ operator: modifier < 0 ? '-' : '+' }), new NumericTerm({ number: Math.abs(modifier) }));
  roll.resetFormula();
  return modifier;
}

/** @type {import('../../../rules/feature-descriptor.js').FeatureDescriptor} */
export const swiftRegeneration = {
  id: 'talent.prg.swift-regeneration',
  group: 'surges.progression',
  match: matchFor('talent.prg.swift-regeneration'),
  defaultMode: 'auto',
  hooks: {
    preDamageRolled(ctx) {
      if (ctx.item?.system?.id !== matchFor('action.regenerate').id || ctx.item?.actor?.uuid !== ctx.actor.uuid) return;
      swiftRegenerate(ctx.roll, ctx.actor);
    },
    preInjuryRoll(ctx) {
      swiftInjuryBonus(ctx.roll, ctx.actor);
    },
  },
};
