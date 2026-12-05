// @ts-check
/**
 * Raising low dice to a floor (Reliable Progression). Pure: no Foundry globals.
 *
 * A "fixed result" substitution: a die that came up below the floor is read as the floor instead. The floor never goes above the
 * die's own faces, and dice that were dropped by a keep modifier are left alone.
 */

/**
 * @typedef {{ result: number, active?: boolean, discarded?: boolean }} DieResult
 */

/**
 * The floor that applies to a die with this many faces.
 * @param {number} floor
 * @param {number} faces
 * @returns {number}
 */
export const floorFor = (floor, faces) => Math.max(0, Math.min(Math.trunc(Number(floor)) || 0, Math.trunc(Number(faces)) || 0));

/**
 * Raises the results below the floor, in place.
 * @param {DieResult[]} results
 * @param {number} floor
 * @param {number} faces
 * @returns {number} How many results were raised.
 */
export function raiseResults(results, floor, faces) {
  const limit = floorFor(floor, faces);
  let raised = 0;
  for (const entry of results ?? []) {
    if (!entry || entry.active === false || entry.discarded === true) continue;
    if (Number.isFinite(entry.result) && entry.result < limit) {
      entry.result = limit;
      raised++;
    }
  }
  return raised;
}

/**
 * @typedef {Object} PlainHeal The facts of a roll made of one die and a flat number (`1d6 + 2`).
 * @property {number} number Dice rolled.
 * @property {number} faces
 * @property {string} operator `+` or `-` between the die and the number.
 * @property {number} flat
 */

/**
 * The expected value of the plain roll.
 * @param {number} faces
 * @param {number} flat
 */
const average = (faces, flat) => (faces + 1) / 2 + flat;

/**
 * The formula Swift Regeneration rolls instead of a plain `1d6 + tier` when it heals more on average: one die sized by the
 * Progression ranks plus the Progression modifier. Null when the roll is not that plain shape, or the ranks give nothing better.
 * @param {PlainHeal | null} facts
 * @param {{ faces: number | null, modifier: number }} swift The die the ranks give (null with fewer than 2 ranks) and the Progression modifier.
 * @returns {string | null}
 */
export function swiftHealFormula(facts, swift) {
  if (!facts || facts.number !== 1 || facts.faces !== 6 || facts.operator !== '+' || !swift.faces) return null;
  const modifier = Math.trunc(swift.modifier) || 0;
  if (average(swift.faces, modifier) <= average(facts.faces, facts.flat)) return null;
  return `1d${swift.faces} + ${modifier}`;
}

/**
 * Reads `1d6 + 2` from term facts, or null for any other shape.
 * @param {Array<{ faces?: number, number?: number, operator?: string }>} terms
 * @returns {PlainHeal | null}
 */
export function plainHealFacts(terms) {
  if (!Array.isArray(terms) || terms.length !== 3) return null;
  const [die, op, flat] = terms;
  if (!(die?.faces > 0) || !Number.isInteger(die.number) || typeof op?.operator !== 'string' || !Number.isFinite(flat?.number) || flat?.faces) return null;
  return { number: /** @type {number} */ (die.number), faces: /** @type {number} */ (die.faces), operator: op.operator, flat: /** @type {number} */ (flat.number) };
}
