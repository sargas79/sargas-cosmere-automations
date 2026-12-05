// @ts-check
/**
 * Squire links as pure functions (Handbook p. 128; the Take Squire talent, p. 137). No Foundry globals.
 *
 * A squire carries an actor flag that holds its Radiant's uuid and the surges the Radiant shared. How many squires a Radiant may keep
 * equals the Ideal they have spoken (see rules/radiant.js).
 */
import { isSurgeKey } from './surges.js';

/** The flag (below this module's scope) on the squire. */
export const SQUIRE_FLAG = 'squire';

/**
 * @typedef {{ radiant: string, surges: string[] }} SquireLink
 */

/**
 * The link a stored flag value stands for, or null when it holds nothing usable. Unknown surges are dropped.
 * @param {unknown} raw
 * @returns {SquireLink | null}
 */
export function normalizeLink(raw) {
  const value = /** @type {any} */ (raw);
  if (!value || typeof value !== 'object' || typeof value.radiant !== 'string' || !value.radiant || value.radiant.length > 200) return null;
  const surges = Array.isArray(value.surges) ? [...new Set(value.surges.filter(isSurgeKey))] : [];
  return { radiant: value.radiant, surges: /** @type {string[]} */ (surges) };
}

/**
 * Can this actor become the squire of that Radiant? Two different actors, and the squire has not bonded a spren of their own.
 * @param {{ uuid?: string } | null | undefined} radiant
 * @param {{ uuid?: string } | null | undefined} squire
 * @param {{ squireIsRadiant?: boolean }} [facts]
 */
export const canTakeSquire = (radiant, squire, { squireIsRadiant = false } = {}) => !!radiant?.uuid && !!squire?.uuid && radiant.uuid !== squire.uuid && !squireIsRadiant;

/**
 * The surges to grant: only those the Radiant has, once each.
 * @param {string[]} chosen
 * @param {string[]} radiantSurges
 * @returns {string[]}
 */
export const grantableSurges = (chosen, radiantSurges) => [...new Set(chosen.filter((key) => radiantSurges.includes(key)))];

/**
 * How many squires a Radiant may have, and whether they are at the limit.
 * @param {{ count: number, ideal: number }} input `ideal`: the highest Ideal spoken (0 to 4).
 * @returns {{ max: number, full: boolean, over: boolean }}
 */
export function squireRoom({ count, ideal }) {
  const max = Math.max(0, Math.min(4, Math.trunc(ideal) || 0));
  const have = Math.max(0, Math.trunc(count) || 0);
  return { max, full: have >= max, over: have > max };
}
