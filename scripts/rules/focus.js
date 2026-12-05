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

/**
 * The focus actually lost after a reduction (Wary): the amount less the reduction, but at least 1 when anything is lost.
 * @param {number} amount
 * @param {number} reduction
 */
export function reducedLoss(amount, reduction) {
  const n = Math.max(0, Math.trunc(amount) || 0);
  if (n === 0) return 0;
  return Math.max(1, n - Math.max(0, Math.trunc(reduction) || 0));
}

/**
 * Focus after gaining some, never above the maximum.
 * @param {number} current
 * @param {number | null | undefined} max The maximum; a missing one means no cap.
 * @param {number} amount
 * @returns {{ next: number, gained: number }}
 */
export function afterGaining(current, max, amount) {
  const cap = typeof max === 'number' && Number.isFinite(max) ? max : Infinity;
  const base = Math.trunc(current) || 0;
  const next = Math.max(base, Math.min(cap, base + Math.max(0, Math.trunc(amount))));
  return { next, gained: next - base };
}
