// @ts-check
/**
 * What conditions do to d20 tests, as pure functions returning roll modifiers (see rules/roll-mods.js). No Foundry globals.
 */

/** Perception skill id in cosmere-rpg. */
export const PERCEPTION = 'prc';

/**
 * Disoriented (Handbook p. 293): disadvantage on Perception tests.
 * @param {{ skillId?: string | null }} test
 * @param {string} label
 */
export function disorientedMod({ skillId }, label) {
  return skillId === PERCEPTION ? { disadvantage: true, label } : null;
}

/**
 * Is this item a reaction?
 * @param {any} item
 */
export function isReaction(item) {
  return item?.system?.activation?.cost?.type === 'rea';
}
