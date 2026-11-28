// @ts-check
/**
 * Spending or losing focus on an actor, through the relay (so a player can pay for their own talents and the GM can charge
 * any actor). The arithmetic is in rules/focus.js.
 */
import { PATHS } from '../rules/paths.js';
import { afterLosing, afterSpending } from '../rules/focus.js';
import { run as relayRun } from './relay.js';

/** The actor's current focus. @param {any} actor */
export const currentFocus = (actor) => Number(actor?.system?.resources?.foc?.value ?? 0);

/**
 * Pays a focus cost. Nothing is written when the actor cannot afford it.
 * @param {any} actor
 * @param {number} cost
 * @returns {Promise<boolean>} Whether it was paid.
 */
export async function spendFocus(actor, cost) {
  const next = afterSpending(currentFocus(actor), cost);
  if (next === null) return false;
  return (await relayRun('updateActor', { actorUuid: actor.uuid, changes: { [PATHS.resourceValue('foc')]: next } })).ok;
}

/**
 * Loses focus as a penalty: as much as the actor has, down to 0.
 * @param {any} actor
 * @param {number} amount
 * @returns {Promise<number>} How much was actually lost.
 */
export async function loseFocus(actor, amount) {
  const before = currentFocus(actor);
  const next = afterLosing(before, amount);
  if (next === before) return 0;
  const result = await relayRun('updateActor', { actorUuid: actor.uuid, changes: { [PATHS.resourceValue('foc')]: next } });
  return result.ok ? before - next : 0;
}

/** Gives focus back (an undone payment), up to the actor's maximum. @param {any} actor @param {number} amount */
export async function refundFocus(actor, amount) {
  const max = Number(actor?.system?.resources?.foc?.max?.value ?? Infinity);
  const next = Math.min(max, currentFocus(actor) + amount);
  await relayRun('updateActor', { actorUuid: actor.uuid, changes: { [PATHS.resourceValue('foc')]: next } });
}
