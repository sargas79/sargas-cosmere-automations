// @ts-check
/**
 * Who may use Opportunist on a plot die, as a pure function. No Foundry globals.
 *
 * Opportunist (Handbook p. 75) lets a character reroll their own plot die once per round. Watchful Eye (p. 76) lets them
 * use that same once-per-round reroll for an ally who agrees, up to 20 ft away, by rerolling that ally's plot die. Sure Outcome and Double Down build
 * on it, so they ask the same question.
 */

/** The reach of Watchful Eye, in feet. */
export const WATCHFUL_EYE_RANGE = 20;

/**
 * @typedef {Object} AccessFacts
 * @property {boolean} hasOpportunist The actor has the talent and its automation is on.
 * @property {boolean} hasWatchfulEye The actor has Watchful Eye and its automation is on.
 * @property {boolean} isRoller The die belongs to the actor's own roll.
 * @property {boolean} allyInRange The roller is a willing ally within reach.
 * @property {unknown} state What was already done to this die (null when untouched).
 * @property {number} usesLeft Opportunist uses left this round.
 */

/**
 * How the actor may use Opportunist on this die: on their own roll (`own`), on an ally's through Watchful Eye
 * (`watchful-eye`), or not at all (null). A die that was already rerolled or set cannot be used on again, and each
 * character has one use per round.
 * @param {AccessFacts} facts
 * @returns {'own' | 'watchful-eye' | null}
 */
export function opportunistAccess({ hasOpportunist, hasWatchfulEye, isRoller, allyInRange, state, usesLeft }) {
  if (!hasOpportunist || usesLeft <= 0 || state) return null;
  if (isRoller) return 'own';
  return hasWatchfulEye && allyInRange ? 'watchful-eye' : null;
}
