// @ts-check
/**
 * Abrasion talents (Handbook p. 214) that the module automates. The surge action itself is rolled by the Handbook and its infusions
 * are tracked by sargas-cosmere-infusion; Distant Surgebinding (id `distant-abrasion`), Frictionless Motion, Graceful Skating, Smooth
 * Operator and Stormlight Reclamation are infusion features and Reverse Abrasion is manual (see the README).
 *
 * - Slick Combatant: after a melee weapon hit by a character infused with Abrasion, offers one extra die once per round (the size
 *   grows with Abrasion ranks). The prompt asks the table to confirm the attack came mid-Move; the Prone risk is the GM's.
 * - Slippery Target: while infused with Abrasion, Reactive Strikes against the character have a disadvantage, and a graze on them is
 *   flagged on the damage card (attacks can't graze them).
 */
import { addMessageNote } from '../../../core/chat-notes.js';
import { addDamageRider, hasRider } from '../../../core/damage-riders.js';
import { isInfused } from '../../../core/infusion-bridge.js';
import { registerPromptHandler } from '../../../core/prompt.js';
import { surgeRank } from '../../../core/surges.js';
import { refundUse, spendUse, usesLeft } from '../../../core/uses.js';
import { matchFor } from '../../../data/handbook-ids.js';
import { attackFacts, isWeaponOrUnarmedAttack } from '../../../rules/attacks.js';
import { isRangedAttack } from '../../../rules/hunter.js';
import { slickCombatantDie } from '../../../rules/dustbringer.js';
import { firstTime } from '../../../rules/stances.js';
import { answerKey, t } from '../../talents/warrior/common.js';

/** Results already answered. @type {Set<string>} */
const answered = new Set();

/** The use key of Slick Combatant. */
const SLICK_USE = 'slick-combatant';

/* --- Slick Combatant --- */

/** Prompt handler of `talent.abr.slick-combatant.add`. */
export const slickHandler = {
  async apply({ actor, data }) {
    const message = await fromUuid(data.messageUuid);
    if (!message?.damageRolls?.length) throw new Error('the card has no damage');
    if (hasRider(message, 'slick-combatant')) return {};
    if (!(await spendUse(actor, SLICK_USE))) {
      ui.notifications.info(t('SARGAS_CA.Talents.SlickCombatant.Already', { name: actor.name }));
      return {};
    }
    const result = await addDamageRider(message, { id: 'slick-combatant', label: t('SARGAS_CA.Talents.SlickCombatant.Label'), dice: data.dice });
    if (!result.ok) {
      await refundUse(actor, SLICK_USE);
      throw new Error(result.error ?? 'could not add the damage');
    }
    return { spent: true };
  },
  async undo({ actor, undoData }) {
    if (undoData?.spent) await refundUse(actor, SLICK_USE);
  },
};

registerPromptHandler('talent.abr.slick-combatant.add', slickHandler);

/** @type {import('../../../rules/feature-descriptor.js').FeatureDescriptor} */
export const slickCombatant = {
  id: 'talent.abr.slick-combatant',
  group: 'surges.abrasion',
  match: matchFor('talent.abr.slick-combatant'),
  defaultMode: 'prompt',
  hooks: {
    attackResolved(ctx) {
      if (ctx.outcome !== 'hit' || !ctx.message?.damageRolls?.length || hasRider(ctx.message, 'slick-combatant')) return;
      if (!isWeaponOrUnarmedAttack(attackFacts(ctx.item)) || isRangedAttack(ctx.item) || !isInfused(ctx.actor, 'abr')) return;
      const dice = slickCombatantDie(surgeRank(ctx.actor, 'abr'));
      if (!dice || usesLeft(ctx.actor, SLICK_USE) < 1 || !firstTime(answered, answerKey(ctx, 'slick-combatant'))) return;
      void ctx.prompt({
        title: t('SARGAS_CA.Talents.SlickCombatant.Title', { name: ctx.actor.name }),
        summary: t('SARGAS_CA.Talents.SlickCombatant.Summary', { dice }),
        handler: 'talent.abr.slick-combatant.add',
        data: { messageUuid: ctx.message.uuid, dice },
      });
    },
  },
};

/* --- Slippery Target --- */

/** @type {import('../../../rules/feature-descriptor.js').FeatureDescriptor} */
export const slipperyTarget = {
  id: 'talent.abr.slippery-target',
  group: 'surges.abrasion',
  match: matchFor('talent.abr.slippery-target'),
  defaultMode: 'auto',
  targetRollMods(ctx) {
    if (!ctx.isAttack || ctx.item?.system?.id !== matchFor('action.reactive_strike').id || !isInfused(ctx.actor, 'abr')) return null;
    return { disadvantage: 1, label: t('SARGAS_CA.Talents.SlipperyTarget.RollLabel') };
  },
  hooks: {
    attackResolvedAsTarget(ctx) {
      if (ctx.outcome !== 'graze' || !ctx.message || !isInfused(ctx.actor, 'abr')) return;
      ui.notifications.warn(t('SARGAS_CA.Talents.SlipperyTarget.NoGraze', { name: ctx.actor.name }));
      void addMessageNote(ctx.message, 'slippery-target-graze', { key: 'SARGAS_CA.Talents.SlipperyTarget.Note', params: { name: ctx.actor.name }, icon: 'fa-solid fa-ban' });
    },
  },
};
