// @ts-check
/**
 * Who counts as an ally, as pure functions. No Foundry globals.
 *
 * The system has no notion of sides. Two characters are allies when their tokens share a friendly (or secret... any
 * non-neutral) disposition, and two player characters always are, so a character without a token on the scene still counts.
 */
import { sameSide, withinRange } from './plot-die.js';

/**
 * @param {{ aDisposition?: number, bDisposition?: number, aType?: string, bType?: string }} pair
 */
export function areAllies({ aDisposition, bDisposition, aType, bType }) {
  if (aType === 'character' && bType === 'character') return true;
  return sameSide(aDisposition, bDisposition);
}

/**
 * Is a distance within an optional reach? No reach means any distance (and an unknown one) is fine.
 * @param {number | null | undefined} distance
 * @param {number | null | undefined} reach
 */
export const inReach = (distance, reach) => reach === null || reach === undefined || withinRange(distance, reach);
