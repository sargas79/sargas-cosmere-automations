// @ts-check
/**
 * Radiant facts shared by the Radiant features. Pure: no Foundry globals.
 */

/** The four Ideals in order, with the Handbook key of the goal each one gives (data/handbook-ids.js). */
export const IDEALS = Object.freeze([
  { level: 1, goal: 'goal.speak-the-first-ideal' },
  { level: 2, goal: 'goal.speak-the-second-ideal' },
  { level: 3, goal: 'goal.speak-the-third-ideal' },
  { level: 4, goal: 'goal.speak-the-fourth-ideal' },
]);

/** A goal item is complete at this level (the system's goal level goes from 0 to 3). */
export const GOAL_COMPLETE = 3;

/** Investiture a Wound Regeneration spends to recover from a temporary injury or a permanent one (Handbook p. 137). */
export const WOUND_COST = Object.freeze({ temporary: 2, permanent: 3 });

/**
 * The highest Ideal a character has spoken, from their goal items.
 * @param {Iterable<{ type?: string, system?: { id?: string, level?: number } }>} items
 * @param {Record<number, string>} goalIds Goal `system.id` by Ideal number (1 to 4).
 * @returns {number} 0 when none is complete.
 */
export function idealLevel(items, goalIds) {
  let best = 0;
  for (const item of items ?? []) {
    if (item?.type !== 'goal' || Number(item.system?.level) < GOAL_COMPLETE) continue;
    for (const [level, id] of Object.entries(goalIds)) if (id === item.system?.id) best = Math.max(best, Number(level));
  }
  return best;
}

/**
 * Which Ideal a goal item is, or 0 when it is none of them.
 * @param {{ system?: { id?: string } } | null | undefined} goal
 * @param {Record<number, string>} goalIds
 * @returns {number}
 */
export function idealOfGoal(goal, goalIds) {
  for (const [level, id] of Object.entries(goalIds)) if (id === goal?.system?.id) return Number(level);
  return 0;
}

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
