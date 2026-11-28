// @ts-check
/**
 * What an actor is wearing, as pure functions. No Foundry globals.
 *
 * Well Dressed and Customary Garb care about Presentable armor, or clothing the sheet cannot show: two toggles on the actor
 * (`flags.sargas-cosmere-automations.outfit.fashionable` and `.appropriate`) stand in for it.
 */

/** @typedef {{ type?: string, system?: { equipped?: boolean, alwaysEquipped?: boolean, traits?: Record<string, { active?: boolean } | undefined> } }} ArmorLike */

/**
 * Does the actor wear armor with the Presentable trait active?
 * @param {Iterable<ArmorLike>} items
 */
export function wearsPresentableArmor(items) {
  for (const item of items) {
    if (item?.type !== 'armor') continue;
    const worn = item.system?.equipped === true || item.system?.alwaysEquipped === true;
    if (worn && item.system?.traits?.presentable?.active === true) return true;
  }
  return false;
}

/**
 * @param {{ armor: boolean, toggle: unknown }} outfit `armor`: Presentable armor is worn; `toggle`: the stored flag.
 */
export const dressedUp = ({ armor, toggle }) => armor || toggle === true;
