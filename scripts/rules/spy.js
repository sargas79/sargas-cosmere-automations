// @ts-check
/**
 * Rules of the Spy specialty (Handbook pp. 78-79) as pure functions. No Foundry globals.
 */

/**
 * How many actions an attack's item costs, the starting answer for Mighty's question. Reaction, free and special costs
 * count as 1 because they carry no action number.
 * @param {{ system?: { activation?: { cost?: { type?: string, value?: number | null } } } } | null | undefined} item
 */
export function defaultActions(item) {
  const cost = item?.system?.activation?.cost;
  const value = Number(cost?.value);
  return cost?.type === 'act' && Number.isInteger(value) && value >= 1 && value <= 3 ? value : 1;
}
