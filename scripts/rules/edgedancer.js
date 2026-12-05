// @ts-check
/**
 * Progression facts for the Edgedancer features (Handbook pp. 229-230): which items roll Progression dice, the surge die by rank, and
 * the Investiture From the Brink costs. Pure: no Foundry globals.
 */
import { slickCombatantDie } from './dustbringer.js';

/** The surge power key of Progression. */
export const PROGRESSION = 'prg';

/** Investiture From the Brink costs (Handbook p. 229). */
export const BRINK_COST = 3;

/** `system.id` of the Handbook items that roll a die sized by Progression ranks, besides any item whose power is Progression. */
export const PROGRESSION_DICE_IDS = Object.freeze(['explosive-growth', 'overgrowth', 'swift-regeneration']);

/**
 * Does this item roll a die whose size follows the Progression ranks?
 * @param {{ id?: string, power?: string } | null | undefined} item
 */
export const isProgressionDiceItem = (item) => !!item && (item.power === PROGRESSION || (!!item.id && PROGRESSION_DICE_IDS.includes(item.id)));

/**
 * Faces of the die the surge ranks give (d4 at 1 rank, then d6, d8, d10, d12), or null with no ranks.
 * @param {number} ranks
 * @returns {number | null}
 */
export function surgeFaces(ranks) {
  const die = slickCombatantDie(ranks);
  return die ? Number(die.slice(2)) : null;
}

/**
 * The die Swift Regeneration rolls: it needs 2 ranks, below which the Regenerate formula stays as it is.
 * @param {number} ranks
 * @returns {number | null}
 */
export const swiftFaces = (ranks) => (Math.floor(Number(ranks)) >= 2 ? surgeFaces(ranks) : null);

/**
 * The statuses From the Brink sets on a revived character: Unconscious with 0 health, and the death marks removed.
 */
export const REVIVED_STATUS = 'unconscious';
export const DEATH_STATUSES = Object.freeze(['dead']);
