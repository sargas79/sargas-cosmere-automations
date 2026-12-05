// @ts-check
/**
 * Stoneward and Tension facts as pure functions (Handbook pp. 178, 218 and 233). No Foundry globals.
 */
import { hitOrMiss } from './attack-outcome.js';

/** The marker kind an ally holds for a target they have an advantage against (Cohesive Teamwork). */
export const TEAMWORK_MARKER = 'cohesive-teamwork';

/** The marker kind a Stoneward keeps on themselves while Cohesive Teamwork keeps them from being knocked Prone. */
export const HOLD_MARKER = 'cohesive-hold';

/** Physical defense that Tension Parry (Hardened Defense) adds. */
export const HARDENED_BONUS = 2;

/**
 * Does a Gain Advantage test trigger Cohesive Teamwork? It needs Investiture left, and it does not matter whether the test passed.
 * @param {{ investiture: number, outcome: string | null | undefined }} input
 */
export const teamworkApplies = ({ investiture, outcome }) => Number(investiture) >= 1 && !!outcome;

/**
 * What the raised Physical defense does to an attack that hit: it is a miss when the attack total no longer reaches it.
 * @param {number} attackTotal
 * @param {number} defense The target's Physical defense before the bonus.
 * @param {number} [bonus]
 * @returns {'hit' | 'miss'}
 */
export const raisedOutcome = (attackTotal, defense, bonus = HARDENED_BONUS) => hitOrMiss(Number(attackTotal), Number(defense) + Number(bonus));
