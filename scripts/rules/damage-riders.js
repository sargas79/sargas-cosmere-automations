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

/** Extra dice a rider may add: a count and a die size, such as `4d4`. */
export const DICE_PATTERN = /^[1-9]\d?d(4|6|8|10|12|20)$/;

/**
 * Checks a rider before it is added. A rider is added once per card (its id), either a whole positive `amount` or some `dice`
 * (`4d4`), to the damage roll (default) or, with `roll: 'd20'`, to the attack roll's total.
 * @param {{ id?: unknown, amount?: unknown, dice?: unknown, roll?: unknown, label?: unknown }} rider
 * @param {Record<string, unknown> | null | undefined} applied Riders already on the card, by id.
 * @returns {string | null} A problem, or null when it can be added.
 */
export function checkRider(rider, applied) {
  if (typeof rider?.id !== 'string' || !/^[A-Za-z0-9_-]{1,40}$/.test(rider.id)) return 'rider id must be letters, digits, dashes or underscores';
  if (rider.dice !== undefined) {
    if (typeof rider.dice !== 'string' || !DICE_PATTERN.test(rider.dice)) return 'dice must look like 4d4';
    if (rider.roll === 'd20') return 'dice can only be added to the damage';
  } else {
    const amount = /** @type {number} */ (rider.amount);
    if (!Number.isInteger(amount) || amount < 1 || amount > 999) return 'amount must be a whole number from 1 to 999';
  }
  if (rider.roll !== undefined && rider.roll !== 'damage' && rider.roll !== 'd20') return 'roll must be damage or d20';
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

/**
 * One more die of the same kind as the first dice term of a damage formula (`3d4 + 2` gives `1d4`). Null when the formula has no
 * dice, or when `baseCount` is given and the formula already has more dice than that (the extra die is already counted).
 * @param {string | null | undefined} formula
 * @param {{ baseCount?: number }} [options] `baseCount`: how many dice the action rolls without the extra one.
 * @returns {string | null}
 */
export function extraDieOf(formula, { baseCount } = {}) {
  const match = /(\d*)d(\d+)/i.exec(formula ?? '');
  if (!match) return null;
  const count = match[1] === '' ? 1 : Number(match[1]);
  if (Number.isInteger(baseCount) && count > /** @type {number} */ (baseCount)) return null;
  const dice = `1d${match[2]}`;
  return DICE_PATTERN.test(dice) ? dice : null;
}
