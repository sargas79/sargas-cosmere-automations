// @ts-check
/**
 * Focus arithmetic for talents that spend or lose it. No Foundry globals.
 */

/**
 * Can the character pay this much focus?
 * @param {number} current
 * @param {number} cost
 */
export const canAfford = (current, cost) => Number.isFinite(current) && Number.isFinite(cost) && cost >= 0 && current >= cost;

/**
 * The focus left after paying a cost the character can afford, or null when they cannot.
 * @param {number} current
 * @param {number} cost
 * @returns {number | null}
 */
export const afterSpending = (current, cost) => (canAfford(current, cost) ? current - cost : null);

/**
 * The focus left after losing an amount (a penalty): never below 0, and nothing is refused.
 * @param {number} current
 * @param {number} amount
 */
export const afterLosing = (current, amount) => Math.max(0, Math.trunc(current) - Math.max(0, Math.trunc(amount)));
