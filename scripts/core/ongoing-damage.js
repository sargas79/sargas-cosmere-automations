// @ts-check
/**
 * Ongoing damage: a flat amount at the end of the target's turns for some rounds, as an Afflicted instance (core/conditions.js).
 *
 *   await applyOngoingDamage(target, { amount: 3, type: 'energy', rounds: 2 })
 *
 * The Afflicted feature (features/conditions/afflicted.js) rolls and applies it each turn; the effect ends with its duration.
 */
import { ongoingFormula } from '../rules/ongoing-damage.js';
import { applyCondition } from './conditions.js';

/**
 * @param {any} target
 * @param {{ amount: number, type?: string, rounds?: number }} options `rounds`: how many rounds it lasts (until the scene ends when omitted).
 * @returns {Promise<{ ok: boolean, error?: string }>}
 */
export async function applyOngoingDamage(target, { amount, type = 'energy', rounds }) {
  const formula = ongoingFormula(amount);
  if (!formula) return { ok: false, error: 'BadFormula' };
  const timed = Number.isInteger(rounds) && /** @type {number} */ (rounds) >= 1;
  return applyCondition(target, 'afflicted', { data: { formula, damageType: type }, ...(timed ? { rounds } : { untilSceneEnd: true }) });
}
