// @ts-check
/**
 * Raising dice in a roll that was just evaluated.
 *
 *   raiseDice(roll, 3)                    // every die of the roll that came up below 3 reads 3 instead
 *   raiseDice(roll, 3, { faces: 8 })      // only d8s
 *
 * Done in the system's `damageRoll` hook, which runs after the roll is evaluated and before the card and the graze roll read it,
 * so the total and the dice on the card agree. The rules are in rules/die-floor.js.
 */
import { floorFor, raiseResults } from '../rules/die-floor.js';

/**
 * Raises the low dice of an evaluated roll to the floor and recomputes its total.
 * @param {any} roll
 * @param {number} floor
 * @param {{ faces?: number }} [options] Only dice with this many faces.
 * @returns {number} How many dice were raised.
 */
export function raiseDice(roll, floor, { faces } = {}) {
  if (!roll || !Array.isArray(roll.dice) || !(floor > 0)) return 0;
  let raised = 0;
  for (const die of roll.dice) {
    if (!Array.isArray(die?.results) || (faces !== undefined && die.faces !== faces) || floorFor(floor, die.faces) <= 0) continue;
    raised += raiseResults(die.results, floor, die.faces);
  }
  if (raised > 0 && typeof roll._evaluateTotal === 'function') roll._total = roll._evaluateTotal();
  return raised;
}
