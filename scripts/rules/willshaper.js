// @ts-check
/**
 * Willshaper facts as pure functions (Handbook chapter from p. 190). No Foundry globals.
 */

/** The marker kind an ally holds while Spiritual Cohesion waits for them to use Determined (the target is the Willshaper). */
export const COHESION_MARKER = 'spiritual-cohesion';

/** The use key that limits Spiritual Cohesion to once per scene. */
export const COHESION_USE = 'spiritual-cohesion';

/** What the raise to Cognitive and Spiritual defense is. */
export const COHESION_BONUS = 2;

/**
 * How many allies Spiritual Cohesion reaches: as many as the Ideal spoken (at least one, the talent needs the First).
 * @param {number} ideal 0 to 4.
 */
export const cohesionTargets = (ideal) => Math.max(1, Math.floor(Number(ideal) || 0));
