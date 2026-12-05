// @ts-check
/**
 * Companion links as pure functions. No Foundry globals.
 *
 * A character is linked to one companion actor (an animal companion, for the Hunter talents) through an actor flag that holds
 * the companion's uuid. Everything geometric (is the companion's token near?) is measured by core/companion.js.
 */
import { withinRange } from './plot-die.js';

/** The flag (below this module's scope) on the owner that holds the companion's uuid. */
export const COMPANION_FLAG = 'companion';

/**
 * The uuid a stored flag value stands for, or null when it holds nothing usable.
 * @param {unknown} raw
 * @returns {string | null}
 */
export const linkedUuid = (raw) => (typeof raw === 'string' && raw.length > 0 && raw.length < 200 ? raw : null);

/**
 * Is the companion near enough? An unknown distance (a missing token) is never near.
 * @param {number | null | undefined} distance Feet between the two tokens.
 * @param {number} reach
 */
export const isNear = (distance, reach) => withinRange(distance, reach);

/**
 * Can this actor be linked as a companion of the owner? Not the owner itself, and not an empty value.
 * @param {{ uuid?: string } | null | undefined} owner
 * @param {{ uuid?: string } | null | undefined} companion
 */
export const canLink = (owner, companion) => !!owner?.uuid && !!companion?.uuid && owner.uuid !== companion.uuid;
