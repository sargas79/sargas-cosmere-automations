// @ts-check
/**
 * d20 pools as pure functions. No Foundry globals.
 *
 * A pool is a short list of d20 results rolled ahead of time and kept on an actor. Another character's test card can then take one of
 * the numbers in place of the d20 it shows (Alter Fortune, later Nightform). core/d20-pool.js does the rolling, the storing and the
 * card button; this file holds the decisions.
 */

/** When a pool is refilled. */
export const REFILL_TIMINGS = Object.freeze(['long-rest', 'short-rest', 'round-start', 'turn-start', 'manual']);

/** Who a pool's owner may replace d20s for, relative to the owner. */
export const POOL_TARGETS = Object.freeze(['self', 'ally', 'enemy']);

/** Flag key (below the module scope) holding the pools of an actor, by pool id. */
export const POOL_FLAG = 'd20Pools';

/** Flag key (below the module scope) on a card that records which edits were already made to it, by edit key. */
export const EDITED_FLAG = 'd20Edits';

/**
 * Keeps the usable results of a stored pool: whole numbers from 1 to 20.
 * @param {unknown} raw
 * @returns {number[]}
 */
export function normalizePool(raw) {
  if (!Array.isArray(raw)) return [];
  return raw.map((value) => Math.trunc(Number(value))).filter((value) => Number.isFinite(value) && value >= 1 && value <= 20);
}

/**
 * The pool without one copy of a number. Unchanged when the number is not there.
 * @param {number[]} values
 * @param {number} value
 * @returns {number[]}
 */
export function withoutValue(values, value) {
  const index = values.indexOf(value);
  return index < 0 ? [...values] : [...values.slice(0, index), ...values.slice(index + 1)];
}

/**
 * Does this event refill a pool with this timing?
 * @param {string} timing One of `REFILL_TIMINGS`.
 * @param {{ event: 'rest' | 'roundStart' | 'turnStart', restType?: string }} what
 */
export function refillsOn(timing, { event, restType }) {
  if (event === 'rest') return (timing === 'long-rest' && restType === 'long') || (timing === 'short-rest' && (restType === 'short' || restType === 'long'));
  if (event === 'roundStart') return timing === 'round-start';
  return timing === 'turn-start';
}

/**
 * How the roller stands to the pool's owner.
 * @param {{ sameActor: boolean, allied: boolean }} facts
 * @returns {'self' | 'ally' | 'enemy'}
 */
export const relationOf = ({ sameActor, allied }) => (sameActor ? 'self' : allied ? 'ally' : 'enemy');

/**
 * May the owner replace a d20 for this roller?
 * @param {readonly string[]} who The pool's `who` list.
 * @param {'self' | 'ally' | 'enemy'} relation
 */
export const mayReplaceFor = (who, relation) => who.includes(relation);

/**
 * The key of one edit by one owner on a card, safe as a flag key.
 * @param {string} ownerUuid
 * @param {string} poolId
 */
export const editKey = (ownerUuid, poolId) => `${poolId}-${String(ownerUuid).replace(/[^A-Za-z0-9_-]/g, '_')}`;

/**
 * Was this edit already made to the card?
 * @param {unknown} edits The card's stored map.
 * @param {string} key
 */
export const isEdited = (edits, key) => !!edits && typeof edits === 'object' && !!(/** @type {Record<string, unknown>} */ (edits))[key];

/**
 * @typedef {{ result: number, active?: boolean, discarded?: boolean, rerolled?: boolean, success?: boolean, failure?: boolean, count?: number }} DieResult
 */

/**
 * The result of a die that counts toward the roll: the first one neither dropped by advantage nor rerolled away. Null when the die has none.
 * @param {DieResult[] | null | undefined} results
 * @returns {number | null} Its index.
 */
export function countedIndex(results) {
  const list = Array.isArray(results) ? results : [];
  const index = list.findIndex((entry) => entry && entry.active !== false && entry.discarded !== true && !(entry.rerolled && !entry.count));
  return index >= 0 ? index : list.length > 0 ? 0 : null;
}

/**
 * Puts a number on the counted result of a d20, in place.
 * @param {DieResult[]} results
 * @param {number} value
 * @returns {{ index: number, from: number } | null} Null when the die has no result.
 */
export function setD20Result(results, value) {
  const index = countedIndex(results);
  if (index === null) return null;
  const from = results[index].result;
  results[index].result = value;
  return { index, from };
}

/**
 * The plot die's marks for a face: 1 and 2 are complications, 5 and 6 opportunities.
 * @param {number} face
 * @returns {{ failure?: boolean, success?: boolean, count: number }}
 */
export function plotMarks(face) {
  if (face <= 2) return { failure: true, count: face * 2 };
  return face >= 5 ? { success: true, count: 0 } : { count: 0 };
}

/**
 * Puts a face on the counted result of a plot die, in place, with the marks that face carries.
 * @param {DieResult[]} results
 * @param {number} face
 * @returns {{ index: number, from: number } | null}
 */
export function setPlotResult(results, face) {
  const index = countedIndex(results);
  if (index === null) return null;
  const entry = results[index];
  const from = entry.result;
  entry.result = face;
  delete entry.failure;
  delete entry.success;
  Object.assign(entry, plotMarks(face));
  return { index, from };
}

/**
 * Checks the edits a client asks for on a card: each names a die and a face within it.
 * @param {unknown} edits
 * @returns {string | null} A problem, or null when the edits are fine.
 */
export function checkEdits(edits) {
  if (!Array.isArray(edits) || edits.length === 0 || edits.length > 4) return 'edits must be a short list';
  for (const edit of edits) {
    const faces = edit?.die === 'd20' ? 20 : edit?.die === 'plot' ? 6 : 0;
    if (!faces) return 'an edit names an unknown die';
    if (!Number.isInteger(edit.value) || edit.value < 1 || edit.value > faces) return 'an edit has an impossible value';
  }
  return null;
}
