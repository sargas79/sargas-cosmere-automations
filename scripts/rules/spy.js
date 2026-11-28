// @ts-check
/**
 * Rules of the Spy specialty (Handbook pp. 78-79) as pure functions. No Foundry globals.
 */

/** Item ids of the unarmed attacks Mighty applies to besides weapons (the basic unarmed attack and the Agent ones). */
export const UNARMED_ATTACK_IDS = Object.freeze(['unarmed-attack', 'unarmed_attack', 'cheap-shot', 'subtle-takedown']);

/**
 * Is this item a weapon or unarmed attack, the kind of attack Mighty adds damage to? An attack must be a weapon item or one
 * of the known unarmed actions; surge and ability attacks do not count.
 * @param {{ type?: string, system?: { id?: string } } | null | undefined} item
 */
export function isWeaponOrUnarmed(item) {
  if (!item) return false;
  return item.type === 'weapon' || (!!item.system?.id && UNARMED_ATTACK_IDS.includes(item.system.id));
}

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
