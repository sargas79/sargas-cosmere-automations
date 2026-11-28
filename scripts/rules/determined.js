// @ts-check
/**
 * Determined (Handbook p. 293): when is the "add an Opportunity" button worth showing? Pure.
 *
 * The system has no difficulty for skill tests, so a failure can only be known for an attack against targets, by
 * comparing the total with their defenses. Everything else is `unknown`, and the button still shows there: the
 * player judges whether the test failed.
 */

/**
 * @param {{ total: number, targets?: Array<{ def?: { phy?: number, cog?: number, spi?: number } }> | null }} test
 * @returns {'failure' | 'success' | 'unknown'}
 */
export function testOutcome({ total, targets }) {
  if (!Array.isArray(targets) || targets.length === 0) return 'unknown';
  const defenses = targets.flatMap((t) => [t.def?.phy, t.def?.cog, t.def?.spi]).filter((n) => typeof n === 'number' && Number.isFinite(n));
  if (defenses.length === 0) return 'unknown';
  if (total < Math.min(...defenses)) return 'failure';
  if (total >= Math.max(...defenses)) return 'success';
  return 'unknown';
}

/** The button is hidden only on a test that certainly succeeded. @param {'failure' | 'success' | 'unknown'} outcome */
export const offersDetermined = (outcome) => outcome !== 'success';
