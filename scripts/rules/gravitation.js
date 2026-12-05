// @ts-check
/**
 * Gravitation facts as pure functions (Handbook pp. 223-224). No Foundry globals.
 */
import { slickCombatantDie } from './dustbringer.js';

/** The gravitation rate in feet: where it begins, and what Flying Ace raises it to. */
export const GRAVITATION_RATE = 25;
export const GRAVITATION_RATE_ACE = 40;

/** Feet of movement that add one impact die to Gravitational Slam. */
export const SLAM_FEET_PER_DIE = 10;

/** @param {boolean} flyingAce Does the character have Flying Ace? */
export const gravitationRate = (flyingAce) => (flyingAce ? GRAVITATION_RATE_ACE : GRAVITATION_RATE);

/**
 * Die size at a rank in Gravitation (the same ladder as the other surge dice): 4 at one rank, then 6, 8, 10 and 12.
 * @param {number} ranks
 * @returns {number} 0 with no ranks.
 */
export function dieFaces(ranks) {
  const die = slickCombatantDie(ranks);
  return die ? Number(die.split('d')[1]) : 0;
}

/** Gravitational Slam always rolls d4s (Handbook p. 224); the die does not grow with ranks. */
export const SLAM_DIE_FACES = 4;

/**
 * Damage formula of Gravitational Slam for a distance moved, or null when nothing is rolled (no ranks, or under one die's worth of distance).
 * @param {number} feet Distance the target was moved with the Lashing this turn.
 * @param {number} ranks
 * @returns {string | null}
 */
export function slamFormula(feet, ranks) {
  const count = Math.floor((Number(feet) || 0) / SLAM_FEET_PER_DIE);
  return (Number(ranks) || 0) > 0 && count >= 1 ? `${count}d${SLAM_DIE_FACES}` : null;
}

/**
 * Damage the target takes once it has had its chance to avoid the collision.
 * @param {number} total
 * @param {boolean} avoided Did the target succeed on Avoid Danger?
 */
export const slamDamage = (total, avoided) => Math.max(0, Math.trunc(avoided ? Math.floor(total / 2) : total));

/**
 * Investiture a Lashing Shot costs: the distance in gravitation rates, rounded up, and at least 1.
 * @param {number} feet Distance to the target.
 * @param {number} rate Gravitation rate in feet.
 * @returns {number}
 */
export function shotCost(feet, rate) {
  const d = Number(feet);
  const r = Number(rate);
  if (!Number.isFinite(d) || !(r > 0)) return 1;
  return Math.max(1, Math.ceil(d / r));
}
