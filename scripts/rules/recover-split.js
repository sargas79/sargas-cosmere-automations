// @ts-check
/**
 * Splitting a Recover roll between health and focus (Handbook p. 304), as pure functions. No Foundry globals.
 *
 * The roll total is shared out: some goes to health, some to focus. Health cannot go past what is missing, nor focus.
 * Whatever cannot be used is wasted, and a player may also choose to leave some unused.
 */

/** @typedef {{ total: number, healthMissing: number, focusMissing: number }} SplitLimits */

/**
 * @param {number} value
 * @param {number} max
 */
export function missing(value, max) {
  return Math.max(0, Math.trunc(max) - Math.trunc(value));
}

/** @param {number} n @param {number} min @param {number} max */
const clamp = (n, min, max) => Math.min(max, Math.max(min, Number.isFinite(n) ? Math.trunc(n) : 0));

/**
 * The default split: health first, up to what is missing, then the rest to focus, up to what is missing.
 * @param {SplitLimits} limits
 * @returns {{ health: number, focus: number }}
 */
export function defaultSplit({ total, healthMissing, focusMissing }) {
  const pool = Math.max(0, Math.trunc(total));
  const health = Math.min(pool, Math.max(0, healthMissing));
  const focus = Math.min(pool - health, Math.max(0, focusMissing));
  return { health, focus };
}

/**
 * The most each side can take on its own.
 * @param {SplitLimits} limits
 * @returns {{ health: number, focus: number }}
 */
export function maxima({ total, healthMissing, focusMissing }) {
  const pool = Math.max(0, Math.trunc(total));
  return { health: Math.min(pool, Math.max(0, healthMissing)), focus: Math.min(pool, Math.max(0, focusMissing)) };
}

/**
 * After the player changes one side, the other side takes what is left of the roll (up to its own limit), so the
 * two always fit within the total.
 * @param {SplitLimits} limits
 * @param {'health' | 'focus'} changed Which side the player edited.
 * @param {number} value The new value for that side (clamped to what is allowed).
 * @returns {{ health: number, focus: number }}
 */
export function rebalance(limits, changed, value) {
  const cap = maxima(limits);
  const pool = Math.max(0, Math.trunc(limits.total));
  if (changed === 'health') {
    const health = clamp(value, 0, cap.health);
    return { health, focus: Math.min(pool - health, cap.focus) };
  }
  const focus = clamp(value, 0, cap.focus);
  return { health: Math.min(pool - focus, cap.health), focus };
}

/**
 * Checks a split against the limits.
 * @param {SplitLimits} limits
 * @param {{ health: number, focus: number }} split
 * @returns {{ ok: true, health: number, focus: number, wasted: number } | { ok: false, reason: 'not-whole' | 'negative' | 'too-much-health' | 'too-much-focus' | 'over-total' }}
 */
export function checkSplit(limits, { health, focus }) {
  if (!Number.isInteger(health) || !Number.isInteger(focus)) return { ok: false, reason: 'not-whole' };
  if (health < 0 || focus < 0) return { ok: false, reason: 'negative' };
  if (health > Math.max(0, limits.healthMissing)) return { ok: false, reason: 'too-much-health' };
  if (focus > Math.max(0, limits.focusMissing)) return { ok: false, reason: 'too-much-focus' };
  const total = Math.max(0, Math.trunc(limits.total));
  if (health + focus > total) return { ok: false, reason: 'over-total' };
  return { ok: true, health, focus, wasted: total - health - focus };
}

/**
 * The total of a Recover card: the sum of its damage rolls times the button's multiplier (the system applies the
 * absolute value of the multiplier), rounded down.
 * @param {number[]} totals
 * @param {number} [multiplier]
 */
export function recoverTotal(totals, multiplier = 1) {
  const sum = totals.reduce((acc, n) => acc + (Number.isFinite(n) ? n : 0), 0);
  const factor = Number.isFinite(multiplier) && multiplier !== 0 ? Math.abs(multiplier) : 1;
  return Math.max(0, Math.floor(sum * factor));
}
