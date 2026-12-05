// @ts-check
/**
 * Investiture arithmetic for talents that pay Investiture themselves. Pure: no Foundry globals.
 *
 * A Handbook action can already take Investiture through its own consume dialog. A talent triggered by that action that also
 * charges would take the same Investiture twice, so what the action consumed is counted against the talent's price.
 */

/**
 * @typedef {{ type?: string, resource?: string, value?: { actual?: number } }} ConsumeEntry
 */

/** Does this item's cost list take Investiture? @param {ConsumeEntry[] | null | undefined} consumption `item.system.activation.consumption` */
export const costsInvestiture = (consumption) => Array.isArray(consumption) && consumption.some((entry) => entry?.type === 'resource' && entry.resource === 'inv');

/**
 * The Investiture a use actually took: what the consume dialog confirmed (`options.consumeResponse`), counted only when the item
 * lists an Investiture cost.
 * @param {ConsumeEntry[] | null | undefined} consumption The item's cost list.
 * @param {ConsumeEntry[] | null | undefined} response The confirmed entries of the use.
 * @returns {number}
 */
export function investitureConsumed(consumption, response) {
  if (!costsInvestiture(consumption) || !Array.isArray(response)) return 0;
  let total = 0;
  for (const entry of response) {
    const actual = Number(entry?.value?.actual);
    if (entry?.type === 'resource' && entry.resource === 'inv' && Number.isFinite(actual) && actual > 0) total += Math.trunc(actual);
  }
  return total;
}

/**
 * What is still to pay once the action took its share.
 * @param {number} amount The talent's price.
 * @param {number} consumed Investiture the action already took.
 * @returns {number} 0 or more.
 */
export const remainingCharge = (amount, consumed) => Math.max(0, Math.trunc(Number(amount) || 0) - Math.max(0, Math.trunc(Number(consumed) || 0)));
