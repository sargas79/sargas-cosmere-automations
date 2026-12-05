// @ts-check
/**
 * Spending Investiture on an actor, through the relay (so a player can pay for their own talents and the GM can charge any
 * actor). Same arithmetic as focus (rules/focus.js).
 */
import { PATHS } from '../rules/paths.js';
import { afterSpending } from '../rules/focus.js';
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
