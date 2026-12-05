// @ts-check
/**
 * Injury items as pure functions. The system stores an injury as an item of type `injury` whose `system.type` says how bad it is and
 * whose `system.duration.remaining` counts what is left of a temporary one. No Foundry globals.
 */

/** Injury types that end on their own. */
export const TEMPORARY_TYPES = Object.freeze(['flesh_wound', 'shallow_injury', 'vicious_injury']);
/** Injury types that do not end on their own. */
export const PERMANENT_TYPES = Object.freeze(['permanent_injury']);

/** @typedef {'temporary' | 'permanent' | 'other'} InjuryKind */

/**
 * Temporary, permanent, or neither (death).
 * @param {unknown} type A `system.type` value.
 * @returns {InjuryKind}
 */
export function injuryKind(type) {
  if (typeof type === 'string' && TEMPORARY_TYPES.includes(type)) return 'temporary';
  if (typeof type === 'string' && PERMANENT_TYPES.includes(type)) return 'permanent';
  return 'other';
}

/**
 * @typedef {Object} InjuryFacts
 * @property {any} item The injury item itself.
 * @property {string} uuid
 * @property {string} name
 * @property {string} type
 * @property {InjuryKind} kind
 * @property {number | null} remaining What is left of a temporary injury, or null when it is not counted.
 */

/**
 * The injuries among some items, optionally only one kind. Death is never listed as something to remove.
 * @param {Iterable<any>} items
 * @param {{ kind?: 'temporary' | 'permanent' | 'any' }} [options]
 * @returns {InjuryFacts[]}
 */
export function listInjuries(items, { kind = 'any' } = {}) {
  /** @type {InjuryFacts[]} */
  const found = [];
  for (const item of items ?? []) {
    if (item?.type !== 'injury') continue;
    const type = String(item.system?.type ?? '');
    const itemKind = injuryKind(type);
    if (itemKind === 'other' || (kind !== 'any' && itemKind !== kind)) continue;
    const remaining = item.system?.duration?.remaining;
    found.push({ item, uuid: String(item.uuid ?? ''), name: String(item.name ?? ''), type, kind: itemKind, remaining: typeof remaining === 'number' && Number.isFinite(remaining) ? remaining : null });
  }
  return found;
}

/**
 * What is left of an injury after taking some off its duration.
 * @param {number | null | undefined} remaining Null (not counted) stays null.
 * @param {number} amount Whole units to take off (negative or fractional values are cleaned up).
 * @returns {{ remaining: number | null, ended: boolean }} `ended` when a counted duration reaches 0.
 */
export function shortenedDuration(remaining, amount) {
  if (typeof remaining !== 'number' || !Number.isFinite(remaining)) return { remaining: null, ended: false };
  const next = Math.max(0, Math.trunc(remaining) - Math.max(0, Math.trunc(amount) || 0));
  return { remaining: next, ended: next === 0 };
}
