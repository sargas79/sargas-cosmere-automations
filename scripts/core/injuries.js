// @ts-check
/**
 * Injury helper: list, remove and shorten the injury items of an actor.
 *
 *   listInjuries(actor, { kind: 'temporary' })   // [{ item, name, type, kind, remaining }]
 *   await removeInjury(item)                      // the injury is healed
 *   await shortenInjury(item, 2)                  // takes 2 off a temporary injury's duration; removes it at 0
 *
 * A character may not own the injury they change (a Radiant heals an ally, say), so the writes go through the relay: operations
 * `removeInjury` and `updateInjury`, which only ever touch items of type `injury`. The rules are in rules/injuries.js.
 */
import { listInjuries as listFrom, shortenedDuration } from '../rules/injuries.js';
import { isUuid } from '../rules/relay-validate.js';
import { registerOperation, run as relayRun } from './relay.js';

/** @param {string} uuid */
async function injuryAt(uuid) {
  const item = await fromUuid(uuid);
  if (!item || item.type !== 'injury') throw new Error('injury not found');
  return item;
}

registerOperation('removeInjury', {
  validate: (p) => (isUuid(p?.itemUuid) ? null : 'itemUuid is required'),
  async canRunLocally(p) {
    const item = await fromUuid(p.itemUuid);
    return !!item?.canUserModify?.(game.user, 'delete');
  },
  async run(p) {
    const item = await injuryAt(p.itemUuid);
    await item.delete();
    return { uuid: p.itemUuid };
  },
});

registerOperation('updateInjury', {
  validate: (p) => {
    if (!isUuid(p?.itemUuid)) return 'itemUuid is required';
    return Number.isInteger(p.remaining) && p.remaining >= 0 ? null : 'remaining must be a whole number of at least 0';
  },
  async canRunLocally(p) {
    const item = await fromUuid(p.itemUuid);
    return !!item?.canUserModify?.(game.user, 'update');
  },
  async run(p) {
    const item = await injuryAt(p.itemUuid);
    await item.update({ 'system.duration.remaining': p.remaining });
    return { uuid: p.itemUuid, remaining: p.remaining };
  },
});

/**
 * The injuries an actor has, optionally one kind (temporary or permanent). Death is never listed.
 * @param {any} actor
 * @param {{ kind?: 'temporary' | 'permanent' | 'any' }} [options]
 * @returns {import('../rules/injuries.js').InjuryFacts[]}
 */
export const listInjuries = (actor, options) => listFrom(Array.from(actor?.items ?? []), options);

/**
 * Heals an injury by removing its item.
 * @param {any} item The injury item.
 * @returns {Promise<boolean>}
 */
export async function removeInjury(item) {
  if (item?.type !== 'injury' || !item.uuid) return false;
  return (await relayRun('removeInjury', { itemUuid: item.uuid })).ok;
}

/**
 * Takes some off a temporary injury's duration; the injury is removed when nothing is left. An injury whose duration is not
 * counted (a permanent one) is left alone.
 * @param {any} item The injury item.
 * @param {number} amount
 * @returns {Promise<{ ok: boolean, removed: boolean, remaining: number | null }>}
 */
export async function shortenInjury(item, amount) {
  if (item?.type !== 'injury' || !item.uuid) return { ok: false, removed: false, remaining: null };
  const { remaining, ended } = shortenedDuration(item.system?.duration?.remaining, amount);
  if (remaining === null) return { ok: false, removed: false, remaining: null };
  if (ended) return { ok: await removeInjury(item), removed: true, remaining: 0 };
  const result = await relayRun('updateInjury', { itemUuid: item.uuid, remaining });
  return { ok: result.ok, removed: false, remaining };
}
