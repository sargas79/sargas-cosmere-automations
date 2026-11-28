// @ts-check
/**
 * Limited uses ("once per round", "once per turn", "once per scene") as pure functions. No Foundry globals.
 *
 * The state is one plain object per actor, `{ [key]: { scope, count } }`, kept in an actor flag by core/uses.js. A use
 * is recorded when it is spent and forgotten when the timing hook of its scope fires (round start, turn start, scene end).
 */

/** @typedef {'round' | 'turn' | 'scene'} UseScope */
/** @typedef {{ scope: UseScope, count: number }} UseEntry */
/** @typedef {Record<string, UseEntry | null | undefined>} UsesState */

export const USE_SCOPES = Object.freeze(['round', 'turn', 'scene']);

/**
 * Which scopes a timing event clears. A scene ending also ends the round and turn that were running.
 * @param {'roundStart' | 'turnStart' | 'sceneEnd'} event
 * @returns {UseScope[]}
 */
export function scopesClearedBy(event) {
  if (event === 'sceneEnd') return ['round', 'turn', 'scene'];
  if (event === 'roundStart') return ['round', 'turn'];
  return ['turn'];
}

/** A clean copy of a stored state: only well-formed entries survive. @param {unknown} raw @returns {UsesState} */
export function normalizeState(raw) {
  /** @type {UsesState} */
  const state = {};
  if (!raw || typeof raw !== 'object') return state;
  for (const [key, entry] of Object.entries(raw)) {
    const e = /** @type {any} */ (entry);
    if (e && USE_SCOPES.includes(e.scope) && Number.isInteger(e.count) && e.count > 0) state[key] = { scope: e.scope, count: e.count };
  }
  return state;
}

/**
 * How many uses are left.
 * @param {unknown} raw The stored state.
 * @param {string} key
 * @param {number} [limit] Uses per period. Default 1.
 */
export function usesLeft(raw, key, limit = 1) {
  const spent = normalizeState(raw)[key]?.count ?? 0;
  return Math.max(0, limit - spent);
}

/**
 * The entry to store after spending one use, or null when none is left.
 * @param {unknown} raw
 * @param {string} key
 * @param {UseScope} scope
 * @param {number} [limit]
 * @returns {UseEntry | null}
 */
export function spendEntry(raw, key, scope, limit = 1) {
  if (!USE_SCOPES.includes(scope) || usesLeft(raw, key, limit) <= 0) return null;
  return { scope, count: (normalizeState(raw)[key]?.count ?? 0) + 1 };
}

/**
 * The keys to forget after a timing event (those whose scope it clears).
 * @param {unknown} raw
 * @param {UseScope[]} scopes
 * @returns {string[]}
 */
export function keysToClear(raw, scopes) {
  return Object.entries(normalizeState(raw))
    .filter(([, entry]) => entry && scopes.includes(entry.scope))
    .map(([key]) => key);
}
