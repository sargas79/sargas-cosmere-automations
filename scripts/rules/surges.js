// @ts-check
/**
 * Surge facts shared by the Radiant features (Handbook ch. 5 and 6). Pure: no Foundry globals.
 */

/** The ten surge keys: the `system.power` of surge talents and the key of the surge skill on the sheet. */
export const SURGE_KEYS = Object.freeze(['abr', 'adh', 'chs', 'dvs', 'grv', 'ill', 'prg', 'tsn', 'trs', 'trp']);

/** @param {unknown} key @returns {boolean} */
export const isSurgeKey = (key) => typeof key === 'string' && SURGE_KEYS.includes(key);

/** Spren bond range in feet: the base value and the one Deepened Bond gives (Handbook pp. 128 and 135). */
export const SPREN_RANGE = Object.freeze({ base: 30, deepened: 100 });

/** The flag (below this module's scope) on a Radiant that holds a spren bond range set by hand. */
export const SPREN_RANGE_FLAG = 'sprenRange';

/**
 * The spren bond range a stored flag value stands for; the base range when nothing usable is stored.
 * @param {unknown} stored
 * @returns {number}
 */
export function sprenRangeFrom(stored) {
  const n = Number(stored);
  return Number.isFinite(n) && n > 0 ? n : SPREN_RANGE.base;
}

/**
 * The widest of several ranges, never less than the base range. Unusable values are ignored.
 * @param {unknown[]} values
 * @returns {number}
 */
export function widestRange(values) {
  let best = SPREN_RANGE.base;
  for (const value of values) {
    const n = Number(value);
    if (Number.isFinite(n) && n > best) best = n;
  }
  return best;
}

/**
 * Ranks in a skill, as a whole number of at least 0.
 * @param {Record<string, { rank?: unknown }> | null | undefined} skills `actor.system.skills`
 * @param {string} key
 * @returns {number}
 */
export function rankFrom(skills, key) {
  return Math.max(0, Math.trunc(Number(skills?.[key]?.rank ?? 0)) || 0);
}

/**
 * A surge modifier worked out by hand (rank plus the attribute's value), for when the actor has no `getSkillMod`.
 * @param {{ skills?: Record<string, any>, attributes?: Record<string, any> } | null | undefined} system `actor.system`
 * @param {string} key
 * @returns {number}
 */
export function modifierFrom(system, key) {
  const skill = system?.skills?.[key];
  const attribute = skill?.attribute;
  const value = Number(system?.attributes?.[attribute]?.value ?? 0);
  return rankFrom(system?.skills, key) + (Number.isFinite(value) ? Math.trunc(value) : 0);
}

/**
 * The surges an actor has: the keys of its `power` items that are surges, once each and in item order.
 * @param {Iterable<{ type?: string, system?: { id?: string } }>} items
 * @returns {string[]}
 */
export function surgesOf(items) {
  /** @type {string[]} */
  const found = [];
  for (const item of items ?? []) {
    const key = item?.system?.id;
    if (item?.type === 'power' && typeof key === 'string' && isSurgeKey(key) && !found.includes(key)) found.push(key);
  }
  return found;
}
