// @ts-check
/**
 * Opportunist (Agent key talent, Handbook p. 75): once per round, a character who rolls a plot die may reroll it and must
 * keep the new result.
 *
 * The module adds a "Reroll plot die" button to the owner's roll cards that carry a plot die. Pressing it spends the
 * character's once-per-round use (the uses tracker, core/uses.js), rerolls only the plot die and redraws the card with
 * the new face and total. A die that was already rerolled or set cannot be used on again. In Prompt mode the button asks
 * for confirmation first.
 *
 * `opportunistContext(ctx)` answers "may this character use Opportunist on this die, and how?" for the talents that
 * build on it: Watchful Eye (an ally's die), Sure Outcome (set instead of reroll) and Double Down (a second reroll).
 */
import { matchFor } from '../../../data/handbook-ids.js';
import { usesLeft, spendUse } from '../../../core/uses.js';
import { isAllyWithin } from '../../../core/plot-die.js';
import { warn } from '../../../core/log.js';
import { WATCHFUL_EYE_RANGE, opportunistAccess } from '../../../rules/opportunist.js';
import { hasActiveTalent, t } from '../shared.js';

/** The uses-tracker key of the once-per-round reroll (shared with Watchful Eye). */
export const OPPORTUNIST_USE = 'opportunist';

/**
 * How the character in a plot-die context may use Opportunist: `own`, `watchful-eye` or null.
 * @param {any} ctx The context of a `plotDieActions` call.
 * @returns {'own' | 'watchful-eye' | null}
 */
export function opportunistContext(ctx) {
  const actor = ctx.actor;
  const isRoller = !!ctx.roller && ctx.roller.uuid === actor.uuid;
  const hasWatchfulEye = hasActiveTalent(actor, 'talent.watchful-eye');
  return opportunistAccess({
    hasOpportunist: hasActiveTalent(actor, 'talent.opportunist'),
    hasWatchfulEye,
    isRoller,
    allyInRange: !isRoller && hasWatchfulEye && isAllyWithin(actor, ctx.roller, WATCHFUL_EYE_RANGE),
    state: ctx.state,
    usesLeft: usesLeft(actor, OPPORTUNIST_USE),
  });
}

/**
 * The reroll button, shared by Opportunist and Watchful Eye.
 * @param {any} ctx The context of a `plotDieActions` call.
 * @param {string} id Action id.
 * @param {string} label Button text.
 * @param {string} confirmText Question asked in Prompt mode.
 */
export function rerollAction(ctx, id, label, confirmText) {
  const actor = ctx.actor;
  return {
    id,
    label,
    icon: 'fa-solid fa-dice-d6',
    confirm: ctx.mode === 'prompt' ? { title: label, text: confirmText } : undefined,
    async run(/** @type {any} */ handle) {
      if (!(await spendUse(actor, OPPORTUNIST_USE))) {
        warn(`${actor.name} has no Opportunist use left this round`);
        ui.notifications.warn(t('SARGAS_CA.Talents.Opportunist.NoUse', { name: actor.name }));
        return;
      }
      await handle.reroll({ by: actor.uuid });
    },
  };
}

/** @type {import('../../../rules/feature-descriptor.js').FeatureDescriptor} */
export const opportunist = {
  id: 'talent.opportunist',
  group: 'talents.agent',
  match: matchFor('talent.opportunist'),
  defaultMode: 'auto',
  plotDieActions(ctx) {
    if (opportunistContext(ctx) !== 'own') return [];
    return rerollAction(ctx, 'opportunist.reroll', t('SARGAS_CA.Talents.Opportunist.Button'), t('SARGAS_CA.Talents.Opportunist.Confirm'));
  },
};
