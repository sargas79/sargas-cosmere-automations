// @ts-check
/**
 * Spy specialty talents (Handbook pp. 78-79) that the module automates.
 *
 * - Collected: Cognitive and Spiritual defense +2 (a managed effect, skipped when the Handbook item already has it).
 * - Mighty: after a hit with a weapon or unarmed attack, offers to add (1 + tier) damage for each action the attack used
 *   to the damage card (a damage rider, core/damage-riders.js). The question "how many actions" starts from the action's cost.
 * - Sure Outcome: a button next to the Opportunist reroll that spends 2 focus to set the plot die to a better face instead
 *   of rerolling it. It spends the same once-per-round use as the reroll.
 *
 * Cover Story, High Society Contacts, Mercurial Facade, Plausible Excuse and Subtle Takedown are manual (see the README).
 * Collected and Mighty are shared by other specialties; later milestones only verify them.
 */
import { matchFor } from '../../../data/handbook-ids.js';
import { registerPromptHandler } from '../../../core/prompt.js';
import { addDamageRider, hasRider } from '../../../core/damage-riders.js';
import { askNumber } from '../../../core/dialogs.js';
import { currentFocus, refundFocus, spendFocus } from '../../../core/focus.js';
import { refundUse, spendUse } from '../../../core/uses.js';
import { perActionDamage } from '../../../rules/damage-riders.js';
import { add } from '../../../rules/effect-changes.js';
import { canAfford } from '../../../rules/focus.js';
import { PATHS } from '../../../rules/paths.js';
import { sureOutcomeFace } from '../../../rules/plot-die.js';
import { attackFacts, isWeaponOrUnarmedAttack } from '../../../rules/attacks.js';
import { defaultActions } from '../../../rules/spy.js';
import { firstTime } from '../../../rules/stances.js';
import { OPPORTUNIST_USE, opportunistContext } from './opportunist.js';
import { dropProvidedChanges, t } from '../shared.js';

/* --- Collected --- */

/** @type {import('../../../rules/feature-descriptor.js').FeatureDescriptor} */
export const collected = {
  id: 'talent.collected',
  group: 'talents.agent',
  match: matchFor('talent.collected'),
  defaultMode: 'auto',
  effects: (ctx) => dropProvidedChanges(ctx, [{ key: 'defense', name: t('SARGAS_CA.Talents.Collected.EffectName'), changes: [add(PATHS.defenseBonus('cog'), 2), add(PATHS.defenseBonus('spi'), 2)] }]),
};

/* --- Mighty --- */

/** Attacks already offered Mighty, by message. @type {Set<string>} */
const offered = new Set();

/**
 * Asks how many actions the attack used and adds the damage. Exported for the tests; the prompt card calls it.
 * @param {{ actor: any, data: { messageUuid: string, defaultActions: number } }} context
 */
export async function addMighty({ actor, data }) {
  const message = await fromUuid(data.messageUuid);
  if (!message?.damageRolls?.length) throw new Error('the card has no damage');
  if (hasRider(message, 'mighty')) return {};
  const actions = await askNumber({ title: t('SARGAS_CA.Talents.Mighty.DialogTitle'), label: t('SARGAS_CA.Talents.Mighty.DialogLabel'), value: data.defaultActions, min: 0, max: 3 });
  const amount = perActionDamage({ tier: Number(actor.system?.tier ?? 0), actions: actions ?? 0 });
  if (amount < 1) {
    ui.notifications.info(t('SARGAS_CA.Talents.Mighty.NothingAdded', { name: actor.name }));
    return {};
  }
  const result = await addDamageRider(message, { id: 'mighty', label: t('SARGAS_CA.Talents.Mighty.Label'), amount });
  if (!result.ok) throw new Error(result.error ?? 'could not add the damage');
  return { amount };
}

registerPromptHandler('talent.mighty.add', { apply: addMighty });

/** @type {import('../../../rules/feature-descriptor.js').FeatureDescriptor} */
export const mighty = {
  id: 'talent.mighty',
  group: 'talents.agent',
  match: matchFor('talent.mighty'),
  defaultMode: 'prompt',
  hooks: {
    attackResolved(ctx) {
      if (ctx.outcome !== 'hit' || !isWeaponOrUnarmedAttack(attackFacts(ctx.item)) || !ctx.message?.damageRolls?.length || hasRider(ctx.message, 'mighty')) return;
      if (!firstTime(offered, { messageId: ctx.message.id, targetUuid: '', stanceId: 'mighty' })) return;
      void ctx.prompt({
        title: t('SARGAS_CA.Talents.Mighty.Title', { name: ctx.actor.name }),
        summary: t('SARGAS_CA.Talents.Mighty.Summary', { tier: Number(ctx.actor.system?.tier ?? 0) }),
        handler: 'talent.mighty.add',
        data: { messageUuid: ctx.message.uuid, defaultActions: defaultActions(ctx.item) },
      });
    },
  },
};

/* --- Sure Outcome --- */

/** Focus Sure Outcome costs. */
export const SURE_OUTCOME_COST = 2;

/** @type {import('../../../rules/feature-descriptor.js').FeatureDescriptor} */
export const sureOutcome = {
  id: 'talent.sure-outcome',
  group: 'talents.agent',
  match: matchFor('talent.sure-outcome'),
  defaultMode: 'prompt',
  plotDieActions(ctx) {
    const actor = ctx.actor;
    const face = sureOutcomeFace(ctx.face);
    if (face === null || !opportunistContext(ctx) || !canAfford(currentFocus(actor), SURE_OUTCOME_COST)) return [];
    const label = t('SARGAS_CA.Talents.SureOutcome.Button', { cost: SURE_OUTCOME_COST });
    return {
      id: 'sure-outcome.set',
      label,
      icon: 'fa-solid fa-bullseye',
      confirm: ctx.mode === 'prompt' ? { title: label, text: t('SARGAS_CA.Talents.SureOutcome.Confirm', { cost: SURE_OUTCOME_COST, face }) } : undefined,
      async run(/** @type {any} */ handle) {
        if (!(await spendUse(actor, OPPORTUNIST_USE))) {
          ui.notifications.warn(t('SARGAS_CA.Talents.Opportunist.NoUse', { name: actor.name }));
          return;
        }
        if (!(await spendFocus(actor, SURE_OUTCOME_COST))) {
          await refundUse(actor, OPPORTUNIST_USE);
          ui.notifications.warn(t('SARGAS_CA.Talents.SureOutcome.NoFocus', { name: actor.name, cost: SURE_OUTCOME_COST }));
          return;
        }
        try {
          await handle.set(face, { by: actor.uuid });
        } catch (err) {
          await refundFocus(actor, SURE_OUTCOME_COST);
          await refundUse(actor, OPPORTUNIST_USE);
          throw err;
        }
      },
    };
  },
};
