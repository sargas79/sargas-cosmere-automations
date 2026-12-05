// @ts-check
/**
 * Surge helpers for the Radiant features: ranks, modifiers, which surges an actor has, and the spren bond range.
 *
 *   surgeRank(actor, 'grv')          // ranks in the Gravitation skill
 *   surgeModifier(actor, 'grv')      // the system's skill modifier (attribute + ranks)
 *   radiantSurges(actor)             // ['grv', 'adh']
 *   sprenBondRange(actor)            // 30, or 100 with Deepened Bond
 *   withinSprenBond(actor, other)    // are the two tokens inside that range?
 *
 * The range is the widest of the base range (30 ft), the actor flag `flags.sargas-cosmere-automations.sprenRange` (a value set by hand)
 * and what the providers registered with `registerSprenRange` say (Deepened Bond gives 100 ft; features/radiant/core/bond.js), so a
 * range-based feature only has to call `sprenBondRange`.
 */
import { MODULE_ID } from '../constants.js';
import { SPREN_RANGE_FLAG, isSurgeKey, modifierFrom, rankFrom, sprenRangeFrom, surgesOf, widestRange } from '../rules/surges.js';
import { withinRange } from '../rules/plot-die.js';
import { distanceBetween } from './plot-die.js';

/**
 * Ranks an actor has in a surge skill.
 * @param {any} actor
 * @param {string} surge A surge key such as `grv`.
 * @returns {number}
 */
export const surgeRank = (actor, surge) => (isSurgeKey(surge) ? rankFrom(actor?.system?.skills, surge) : 0);

/**
 * The modifier for a test with a surge skill: the system's own `getSkillMod` when there is one, else rank plus the attribute.
 * @param {any} actor
 * @param {string} surge
 * @returns {number}
 */
export function surgeModifier(actor, surge) {
  if (!actor || !isSurgeKey(surge)) return 0;
  const value = typeof actor.getSkillMod === 'function' ? Number(actor.getSkillMod(surge)) : NaN;
  return Number.isFinite(value) ? Math.trunc(value) : modifierFrom(actor.system, surge);
}

/**
 * The surges an actor has (its surge power items).
 * @param {any} actor
 * @returns {string[]}
 */
export const radiantSurges = (actor) => surgesOf(actor?.items ?? []);

/**
 * Providers that widen a Radiant's spren bond range. Each is called with the actor and returns a range in feet (0 for none).
 * @type {Array<(actor: any) => number>}
 */
const rangeProviders = [];

/** @param {(actor: any) => number} provider */
export function registerSprenRange(provider) {
  rangeProviders.push(provider);
}

/**
 * The actor's spren bond range in feet.
 * @param {any} actor
 * @returns {number}
 */
export function sprenBondRange(actor) {
  const values = [sprenRangeFrom(actor?.getFlag?.(MODULE_ID, SPREN_RANGE_FLAG))];
  for (const provider of rangeProviders) {
    try {
      values.push(provider(actor));
    } catch {
      // a failing provider widens nothing
    }
  }
  return widestRange(values);
}

/**
 * Are two characters' tokens within the first one's spren bond range? An unknown distance (a missing token) is never within.
 * @param {any} actor The Radiant.
 * @param {any} other
 * @returns {boolean}
 */
export const withinSprenBond = (actor, other) => withinRange(distanceBetween(actor, other), sprenBondRange(actor));
