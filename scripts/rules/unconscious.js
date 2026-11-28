// @ts-check
/** Unconscious (Handbook p. 295): small decisions as pure functions. */

/**
 * Should the character fall Unconscious after a damage application?
 * @param {{ health: number, alreadyUnconscious: boolean }} state
 */
export const fallsUnconscious = ({ health, alreadyUnconscious }) => health <= 0 && !alreadyUnconscious;

/**
 * Is a damage application a heal? `calculated` is the net damage the system computed (negative when healing wins).
 * @param {{ calculated?: number } | null | undefined} damage
 */
export const isHealing = (damage) => (damage?.calculated ?? 0) < 0;

/**
 * What waking up does to health: a character at 0 recovers 1 health.
 * @param {number} health
 * @returns {number | null} The health to write, or null for no change.
 */
export const healthOnWaking = (health) => (health <= 0 ? 1 : null);

/**
 * What happens after healing a character who is Unconscious. A player character is offered the choice; an adversary
 * wakes by itself once it has 1 health or more.
 * @param {{ type: string, health: number, unconscious: boolean }} state
 * @returns {'wake' | 'offer' | 'none'}
 */
export function afterHealing({ type, health, unconscious }) {
  if (!unconscious || health < 1) return 'none';
  return type === 'character' ? 'offer' : 'wake';
}
