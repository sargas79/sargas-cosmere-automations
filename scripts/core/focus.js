// @ts-check
/**
 * Spending or losing focus on an actor, through the relay (so a player can pay for their own talents and the GM can charge
 * any actor). The arithmetic is in rules/focus.js.
 */
import { PATHS } from '../rules/paths.js';
import { afterGaining, afterLosing, afterSpending, reducedLoss } from '../rules/focus.js';
import { consumeRecoveryBlock } from './recovery-block.js';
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
 * Providers that soften an involuntary focus loss (Wary). Each is called with the actor and returns how much to take off
 * (0 for none).
 * @type {Array<(actor: any) => number>}
 */
const lossReducers = [];

/** @param {(actor: any) => number} provider */
export function registerFocusLossReducer(provider) {
  lossReducers.push(provider);
}

/**
 * How much the providers take off a focus loss of this actor.
 * @param {any} actor
 */
export function focusLossReduction(actor) {
  let total = 0;
  for (const provider of lossReducers) {
    try {
      const value = Number(provider(actor));
      if (Number.isFinite(value) && value > 0) total += Math.trunc(value);
    } catch {
      // a failing provider reduces nothing
    }
  }
  return total;
}

/**
 * Loses focus as a penalty: as much as the actor has, down to 0. Providers registered with `registerFocusLossReducer` soften
 * the loss (never below 1).
 * @param {any} actor
 * @param {number} amount
 * @returns {Promise<number>} How much was actually lost.
 */
export async function loseFocus(actor, amount) {
  const before = currentFocus(actor);
  const next = afterLosing(before, reducedLoss(amount, focusLossReduction(actor)));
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

/**
 * Providers that add focus when one character makes another recover focus (Applied Motivation). Each is called with
 * `{ source, target, amount }` and returns extra focus (0 for none).
 * @type {Array<(info: { source: any, target: any, amount: number }) => number>}
 */
const bonusProviders = [];

/** @param {(info: { source: any, target: any, amount: number }) => number} provider */
export function registerFocusBonus(provider) {
  bonusProviders.push(provider);
}

/**
 * Extra focus the providers add for this recovery. Nothing for a character's own recovery.
 * @param {any} source @param {any} target @param {number} amount
 */
export function focusBonusFor(source, target, amount) {
  if (!source?.uuid || !target?.uuid || source.uuid === target.uuid || !(amount > 0)) return 0;
  let bonus = 0;
  for (const provider of bonusProviders) {
    try {
      const extra = Number(provider({ source, target, amount }));
      if (Number.isFinite(extra) && extra > 0) bonus += Math.trunc(extra);
    } catch {
      // a failing provider adds nothing
    }
  }
  return bonus;
}

/**
 * Makes a character recover focus because of another one (a talent of `source`), up to the target's maximum. The
 * providers registered with `registerFocusBonus` may add to it.
 * @param {any} target
 * @param {number} amount
 * @param {{ source?: any }} [options]
 * @returns {Promise<{ gained: number, bonus: number }>} What the target actually gained (nothing when Decaying Touch blocked the recovery).
 */
export async function giveFocus(target, amount, { source = null } = {}) {
  const bonus = focusBonusFor(source, target, amount);
  const max = target?.system?.resources?.foc?.max?.value ?? target?.system?.resources?.foc?.max;
  const { next, gained } = afterGaining(currentFocus(target), max, amount + bonus);
  if (gained === 0) return { gained: 0, bonus };
  if (await consumeRecoveryBlock(target)) return { gained: 0, bonus: 0 };
  const result = await relayRun('updateActor', { actorUuid: target.uuid, changes: { [PATHS.resourceValue('foc')]: next } });
  return { gained: result.ok ? gained : 0, bonus };
}
