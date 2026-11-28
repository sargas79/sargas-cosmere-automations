// @ts-check
/**
 * Rules of the Thief specialty (Handbook pp. 80-81) as pure functions. No Foundry globals.
 */
import { normalizePlotState } from './plot-die.js';

/** Focus lost when Double Down's final result shows a complication. */
export const DOUBLE_DOWN_PENALTY = 2;

/** Feet added to the walking rate by Surefooted. */
export const SUREFOOTED_BONUS = 10;

/**
 * May the character use Double Down on this die now? They must have rerolled it themselves with Opportunist, exactly once.
 * (A die that was only set by Sure Outcome, or already rerolled twice, does not qualify.)
 * @param {unknown} rawState What was already done to the die.
 * @param {string} actorUuid
 */
export function canDoubleDown(rawState, actorUuid) {
  const state = normalizePlotState(rawState);
  return !!state && state.by === actorUuid && state.kind === 'reroll' && state.rerolls === 1;
}
