// @ts-check
/**
 * Armor charges (Shardplate and half-shards keep them in `system.resources.charges`). A character may not own the armor they
 * change (Shattering Blow drains an enemy's), so the write goes through the relay: operation `adjustArmorCharges`.
 */
import { chargedArmor, chargesAfter } from '../rules/warrior.js';
import { isUuid } from '../rules/relay-validate.js';
import { registerOperation, run as relayRun } from './relay.js';

registerOperation('adjustArmorCharges', {
  validate: (p) => (!isUuid(p?.itemUuid) ? 'itemUuid is required' : p.delta === 1 || p.delta === -1 ? null : 'delta must be 1 or -1'),
  async canRunLocally(p) {
    const item = await fromUuid(p.itemUuid);
    return !!item?.canUserModify?.(game.user, 'update');
  },
  async run(p) {
    const item = await fromUuid(p.itemUuid);
    if (!item || item.type !== 'armor') throw new Error('armor not found');
    const charges = item.system?.resources?.charges;
    if (!charges) throw new Error('this armor does not track charges');
    const value = chargesAfter({ value: charges.value, max: charges.max, delta: p.delta });
    await item.update({ 'system.resources.charges.value': value });
    return { uuid: item.uuid, value };
  },
});

/** The armor of an actor that still has a charge to lose, or null. @param {any} actor */
export const armorWithCharge = (actor) => chargedArmor(Array.from(actor?.items ?? []));

/**
 * Changes an armor's charges by one.
 * @param {any} item The armor item.
 * @param {1 | -1} delta
 * @returns {Promise<boolean>}
 */
export async function adjustArmorCharges(item, delta) {
  const result = await relayRun('adjustArmorCharges', { itemUuid: item.uuid, delta });
  return result.ok;
}
