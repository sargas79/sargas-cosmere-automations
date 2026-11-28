// @ts-check
/**
 * Extra damage added to a damage card ("riders"), as pure functions. No Foundry globals.
 */

/**
 * Does a damage formula already contain an extra term (typically dice such as `1d6`)? Case and spaces do not matter and
 * the term must stand on its own, so `2d6` is not found inside `12d6`.
 * @param {string | null | undefined} formula
 * @param {string} extra
 */
export function formulaIncludes(formula, extra) {
  if (!formula || !extra) return false;
  const squash = (/** @type {string} */ text) => text.replace(/\s+/g, '').toLowerCase();
  const wanted = squash(extra).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  return new RegExp(`(^|[+\\-*/(])${wanted}($|[+\\-*/)])`).test(squash(formula));
}

/**
 * Checks a rider before it is added. A rider is added once per card (its id), with a whole positive amount.
 * @param {{ id?: unknown, amount?: unknown, label?: unknown }} rider
 * @param {Record<string, unknown> | null | undefined} applied Riders already on the card, by id.
 * @returns {string | null} A problem, or null when it can be added.
 */
export function checkRider(rider, applied) {
  if (typeof rider?.id !== 'string' || !/^[A-Za-z0-9_-]{1,40}$/.test(rider.id)) return 'rider id must be letters, digits, dashes or underscores';
  const amount = /** @type {number} */ (rider.amount);
  if (!Number.isInteger(amount) || amount < 1 || amount > 999) return 'amount must be a whole number from 1 to 999';
  if (typeof rider.label !== 'string' || rider.label.length === 0 || rider.label.length > 80) return 'label must be 1 to 80 characters';
  if (applied && Object.hasOwn(applied, rider.id)) return 'this rider was already added to the card';
  return null;
}

/**
 * Extra damage a "per action" talent adds: (1 + tier) for every action.
 * @param {{ tier: number, actions: number }} input
 */
export function perActionDamage({ tier, actions }) {
  const n = Math.max(0, Math.floor(actions));
  return n * (1 + Math.max(0, Math.floor(tier)));
}
