// @ts-check
/** Empowered (Handbook p. 293): Investiture refill maths. Pure. */

/**
 * The value to write to refill Investiture, or null when nothing needs doing.
 * @param {{ value?: number, max?: number }} investiture
 * @returns {number | null}
 */
export function refillTarget({ value = 0, max = 0 }) {
  return max > 0 && value < max ? max : null;
}
