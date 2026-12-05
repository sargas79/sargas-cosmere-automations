// @ts-check
/**
 * Ongoing damage as pure functions: a flat amount dealt at the end of each of the target's turns, carried by an Afflicted
 * instance (conditions/afflicted.js rolls the formula and applies it).
 */

/**
 * The Afflicted formula for a flat amount, or null when the amount is not a whole number of at least 1.
 * @param {unknown} amount
 * @returns {string | null}
 */
export function ongoingFormula(amount) {
  const n = Number(amount);
  return Number.isInteger(n) && n >= 1 && n <= 999 ? String(n) : null;
}
