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

/**
 * Total stacks over a set of status effects (a missing count means 1, as in the system).
 * @param {Iterable<any>} effects
 */
export function totalStacks(effects) {
  let total = 0;
  for (const effect of effects) total += Math.max(1, Math.trunc(effect?.system?.stacks ?? 1));
  return total;
}

/**
 * Exhausted (Handbook p. 294): a penalty equal to the stacks on every test.
 * @param {number} stacks
 * @param {string} label
 */
export function exhaustedMod(stacks, label) {
  return stacks > 0 ? { bonus: -stacks, label } : null;
}

/**
 * The result of a test never drops below 0, whatever the penalty.
 * @param {number} total
 */
export const floorAtZero = (total) => Math.max(0, total);

/**
 * Is this item a melee attack? The attack type lives on the weapon (or on the item itself); an item with no attack data
 * counts as melee, which is the system's default attack type.
 * @param {any} item
 */
export function isMeleeAttack(item) {
  const type = item?.system?.attack?.type ?? item?.parent?.system?.attack?.type;
  return type === undefined || type === 'melee';
}
