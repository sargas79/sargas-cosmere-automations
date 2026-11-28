// @ts-check
/**
 * Surprised (Handbook p. 295): helpers. Pure.
 *
 * The condition ends after the character's next turn. A turn that is already running when the condition arrives does not
 * count, so each Surprised effect is marked when a turn starts while it is on, and removed when a turn ends with the mark.
 */
import { MODULE_ID } from '../constants.js';

/** Flag (below this module's scope) that marks an effect as having seen a turn start. */
export const TURN_SEEN = 'turnSeen';

/**
 * @param {Iterable<any>} effects
 * @returns {any[]} The effects not yet marked.
 */
export const unmarked = (effects) => Array.from(effects).filter((effect) => !effect.flags?.[MODULE_ID]?.[TURN_SEEN]);

/**
 * Should the condition end now, at the end of a turn?
 * @param {Iterable<any>} effects
 */
export const endsAfterTurn = (effects) => Array.from(effects).some((effect) => !!effect.flags?.[MODULE_ID]?.[TURN_SEEN]);

/**
 * Is a combatant update an attempt to switch to a fast turn? `changes` is the update data.
 * @param {any} changes
 */
export const switchesToFast = (changes) => changes?.flags?.['cosmere-rpg']?.turnSpeed === 'fast';
