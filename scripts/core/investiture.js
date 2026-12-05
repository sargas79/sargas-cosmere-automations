// @ts-check
/**
 * Spending Investiture on an actor, through the relay (so a player can pay for their own talents and the GM can charge any
 * actor). Same arithmetic as focus (rules/focus.js).
 */
import { SYSTEM_HOOKS } from '../constants.js';
import { PATHS } from '../rules/paths.js';
import { afterSpending } from '../rules/focus.js';
import { investitureConsumed, remainingCharge } from '../rules/investiture.js';
import { run as relayRun } from './relay.js';

/** The actor's current Investiture. @param {any} actor */
export const currentInvestiture = (actor) => Number(actor?.system?.resources?.inv?.value ?? 0);

/** The actor's maximum Investiture. @param {any} actor */
export const maxInvestiture = (actor) => Number(actor?.system?.resources?.inv?.max?.value ?? 0);

/**
 * Pays an Investiture cost. Nothing is written when the actor cannot afford it.
 * @param {any} actor
 * @param {number} cost
 * @returns {Promise<boolean>} Whether it was paid.
 */
export async function spendInvestiture(actor, cost) {
  const next = afterSpending(currentInvestiture(actor), cost);
  if (next === null) return false;
  return (await relayRun('updateActor', { actorUuid: actor.uuid, changes: { [PATHS.resourceValue('inv')]: next } })).ok;
}

/** Gives Investiture back (an undone payment or a failed spend), up to the maximum when one is known. @param {any} actor @param {number} amount */
export async function refundInvestiture(actor, amount) {
  const max = maxInvestiture(actor);
  const next = Math.min(max > 0 ? max : Infinity, currentInvestiture(actor) + amount);
  await relayRun('updateActor', { actorUuid: actor.uuid, changes: { [PATHS.resourceValue('inv')]: next } });
}

/* --- Not paying twice --- */

/** How long a remembered use stays relevant to a talent triggered by it, in milliseconds. */
const RECENT_MS = 120000;

/** Investiture the latest use of each item took. @type {Map<string, { consumed: number, at: number }>} */
const recentUses = new Map();

/**
 * The Investiture a use of an item took, from the options the use hook passes (`consumeResponse` is what the consume dialog confirmed).
 * @param {any} item
 * @param {any} [options]
 * @returns {number}
 */
export const consumedBy = (item, options) => investitureConsumed(item?.system?.activation?.consumption, options?.consumeResponse);

/**
 * JSON-safe record of what a use took, to store in prompt data when a talent pays later: `chargeUnlessConsumed` reads it back.
 * @param {any} item
 * @param {any} [options] The use options of the `useItem` hook.
 * @returns {{ consumedInvestiture: number }}
 */
export const useRecord = (item, options) => ({ consumedInvestiture: options ? consumedBy(item, options) : recentConsumption(item) });

/** What the item's latest use took, when that was just now. @param {any} item */
function recentConsumption(item) {
  const seen = item?.uuid ? recentUses.get(item.uuid) : undefined;
  return seen && Date.now() - seen.at <= RECENT_MS ? seen.consumed : 0;
}

/**
 * Charges a talent's Investiture price, minus what the action that triggered it already took.
 * @param {any} actor Who pays.
 * @param {any} item The action that triggered the talent (used when `useOptions` is not given).
 * @param {{ consumedInvestiture?: number, consumeResponse?: any[] } | null | undefined} useOptions A `useRecord` result, the raw use options, or nothing (then the item's latest use is looked up).
 * @param {number} amount The talent's price.
 * @returns {Promise<{ ok: boolean, charged: number, consumed: number }>} `charged` is what was taken now; refund exactly that.
 */
export async function chargeUnlessConsumed(actor, item, useOptions, amount) {
  const consumed = typeof useOptions?.consumedInvestiture === 'number' ? Math.max(0, useOptions.consumedInvestiture) : useOptions?.consumeResponse ? consumedBy(item, useOptions) : recentConsumption(item);
  const owed = remainingCharge(amount, consumed);
  if (owed === 0) return { ok: true, charged: 0, consumed };
  return { ok: await spendInvestiture(actor, owed), charged: owed, consumed };
}

/** @param {any} item @param {any} options */
function noteUse(item, options) {
  if (!item?.uuid) return;
  recentUses.set(item.uuid, { consumed: consumedBy(item, options), at: Date.now() });
  if (recentUses.size > 200) recentUses.delete(/** @type {string} */ (recentUses.keys().next().value));
}

/** Remembers what each use took. Call once from the `init` hook. */
export function initInvestiture() {
  Hooks.on(SYSTEM_HOOKS.useItem, noteUse);
}

/** Exposed for tests only. */
export const _testing = { noteUse, recentUses };
