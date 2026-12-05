// @ts-check
/**
 * Dustbringer facts as pure functions: the Division action ids, the dice of Slick Combatant and the Division talent numbers.
 * No Foundry globals.
 */

/** `system.id` values of the Division surge action (a compendium copy and an older actor copy). */
export const DIVISION_ACTION_IDS = Object.freeze(['division-attack', 'division']);

/** Dice the Division attack rolls before any talent adds to them. */
export const DIVISION_BASE_DICE = 3;

/**
 * @typedef {Object} ItemFacts
 * @property {string} [id] The item's `system.id`.
 * @property {string} [power] The item's `system.power`.
 */

/** Is this the Division surge's own action? @param {ItemFacts | null | undefined} item */
export const isDivisionAction = (item) => !!item?.id && DIVISION_ACTION_IDS.includes(item.id);

/** Is this the Division action or one of the Division talents' actions? @param {ItemFacts | null | undefined} item */
export const isDivisionItem = (item) => isDivisionAction(item) || item?.power === 'dvs';

/** The facts the checks need, read from a real item. @param {any} item @returns {ItemFacts | null} */
export const itemFacts = (item) => (item ? { id: item.system?.id, power: item.system?.power } : null);

/** Die sizes by surge rank: 1d4 at 1 rank, then 1d6, 1d8, 1d10 and 1d12. */
const RANK_DICE = Object.freeze(['1d4', '1d6', '1d8', '1d10', '1d12']);

/**
 * The extra die Slick Combatant rolls at a rank in Abrasion, or null with no ranks.
 * @param {number} ranks
 * @returns {string | null}
 */
export function slickCombatantDie(ranks) {
  const n = Math.floor(Number(ranks));
  if (!(n >= 1)) return null;
  return RANK_DICE[Math.min(n, RANK_DICE.length) - 1];
}

/**
 * How many of a list of effects Eroding Escape can end with this much Investiture (one per point).
 * @param {number} investiture
 * @param {number} candidates
 */
export const erodingLimit = (investiture, candidates) => Math.max(0, Math.min(Math.floor(investiture), candidates));

/** The statuses whose effects Eroding Escape can end. */
export const ERODING_STATUSES = Object.freeze(['restrained', 'immobilized']);
