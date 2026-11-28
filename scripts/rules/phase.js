// @ts-check
/**
 * Phases of a combat round and how an activation in the combat tracker is read. Pure: no Foundry globals.
 *
 * cosmere-rpg has no initiative order. A round is split into four phases, in this order:
 * fast player characters, fast adversaries, slow player characters, slow adversaries.
 * A combatant starts a turn when someone presses its activation button, which sets a flag on the combatant
 * (`activated`, or `bossFastActivated` for a boss's extra fast turn).
 */
import { SYSTEM_ID } from '../constants.js';

/** @typedef {'fastPC' | 'fastNPC' | 'slowPC' | 'slowNPC'} Phase */
/** @typedef {'fast' | 'slow'} Speed */

/** Phases in round order. @type {readonly Phase[]} */
export const PHASES = Object.freeze(['fastPC', 'fastNPC', 'slowPC', 'slowNPC']);

/**
 * @param {Phase} phase
 * @returns {number} Position in the round, or -1 for an unknown phase.
 */
export function phaseIndex(phase) {
  return PHASES.indexOf(phase);
}

/**
 * The phase a turn belongs to.
 * @param {{ speed: Speed, actorType: string | undefined }} turn `actorType` is the actor's `type`: `character` or `adversary`.
 * @returns {Phase}
 */
export function phaseOf({ speed, actorType }) {
  const side = actorType === 'character' ? 'PC' : 'NPC';
  return /** @type {Phase} */ (`${speed === 'fast' ? 'fast' : 'slow'}${side}`);
}

/**
 * Reads an `updateCombatant` change set. Returns which activation flag just turned on, or null.
 * - `normal`: `flags.cosmere-rpg.activated` became true (the combatant's own turn, fast or slow as set).
 * - `bossFast`: `flags.cosmere-rpg.bossFastActivated` became true (a boss's extra fast turn).
 * @param {any} changes
 * @returns {'normal' | 'bossFast' | null}
 */
export function activationFromChanges(changes) {
  const flags = changes?.flags?.[SYSTEM_ID];
  if (!flags) return null;
  if (flags.bossFastActivated === true) return 'bossFast';
  if (flags.activated === true) return 'normal';
  return null;
}

/**
 * The speed of the turn that an activation starts.
 * @param {'normal' | 'bossFast'} slot
 * @param {Speed} turnSpeed The combatant's current `turnSpeed` flag.
 * @returns {Speed}
 */
export function speedOfActivation(slot, turnSpeed) {
  return slot === 'bossFast' ? 'fast' : turnSpeed;
}

/**
 * Which phases a combatant takes part in each round: one, or two for a boss (its fast and its slow turn).
 * @param {{ actorType: string | undefined, turnSpeed: Speed, isBoss: boolean }} combatant
 * @returns {Phase[]}
 */
export function phasesOfCombatant({ actorType, turnSpeed, isBoss }) {
  if (isBoss) return [phaseOf({ speed: 'fast', actorType }), phaseOf({ speed: 'slow', actorType })];
  return [phaseOf({ speed: turnSpeed, actorType })];
}
