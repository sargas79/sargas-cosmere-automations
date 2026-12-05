// @ts-check
/**
 * Radiant facts shared by the Radiant features. Pure: no Foundry globals.
 */

/** The four Ideals, by number. */
export const IDEALS = Object.freeze([1, 2, 3, 4]);

const IDEAL_WORDS = Object.freeze(['first', 'second', 'third', 'fourth']);
const IDEAL_GOAL = /^speak-the-(first|second|third|fourth)-ideal(?:-([a-z]+))?$/;

/**
 * Reads an Ideal goal's `system.id`: `speak-the-<ordinal>-ideal`, with the order as a suffix in the real items
 * (`speak-the-first-ideal-windrunner`).
 * @param {unknown} id
 * @returns {{ level: number, order: string | null } | null} Null when the id is no Ideal goal.
 */
export function parseIdealGoalId(id) {
  const m = typeof id === 'string' ? IDEAL_GOAL.exec(id) : null;
  return m ? { level: IDEAL_WORDS.indexOf(m[1]) + 1, order: m[2] ?? null } : null;
}

/** A goal item is complete at this level (the system's goal level goes from 0 to 3). */
export const GOAL_COMPLETE = 3;

/** Investiture a Wound Regeneration spends to recover from a temporary injury or a permanent one (Handbook p. 137). */
export const WOUND_COST = Object.freeze({ temporary: 2, permanent: 3 });

/**
 * The highest Ideal a character has spoken, from their goal items.
 * @param {Iterable<{ type?: string, system?: { id?: string, level?: number } }>} items
 * @returns {number} 0 when none is complete.
 */
export function idealLevel(items) {
  let best = 0;
  for (const item of items ?? []) {
    if (item?.type !== 'goal' || Number(item.system?.level) < GOAL_COMPLETE) continue;
    best = Math.max(best, parseIdealGoalId(item.system?.id)?.level ?? 0);
  }
  return best;
}

/**
 * Which Ideal a goal item is, or 0 when it is none of them.
 * @param {{ system?: { id?: string } } | null | undefined} goal
 * @returns {number}
 */
export const idealOfGoal = (goal) => parseIdealGoalId(goal?.system?.id)?.level ?? 0;

/**
 * The cost and kind of recovering from an injury with Wound Regeneration, or null when it cannot be done (death).
 * @param {'temporary' | 'permanent' | 'other'} kind
 * @returns {number | null}
 */
export function woundCost(kind) {
  if (kind === 'temporary') return WOUND_COST.temporary;
  if (kind === 'permanent') return WOUND_COST.permanent;
  return null;
}

/** The orders whose Ideal talents the Handbook ids list. */
export const ORDERS = Object.freeze(['dustbringer', 'edgedancer', 'elsecaller', 'lightweaver', 'skybreaker', 'stoneward', 'truthwatcher', 'willshaper', 'windrunner']);

/** Ordinal words used in the Ideal talent ids. */
const ORDINALS = Object.freeze({ 1: 'first', 2: 'second', 3: 'third', 4: 'fourth' });

/**
 * The Handbook keys of one Ideal's talent in every order (`talent.second-ideal-windrunner`, ...).
 * @param {number} level 1 to 4
 * @returns {string[]}
 */
export function idealTalentKeys(level) {
  const word = /** @type {Record<number, string>} */ (ORDINALS)[level];
  return word ? ORDERS.map((order) => `talent.${word}-ideal-${order}`) : [];
}
