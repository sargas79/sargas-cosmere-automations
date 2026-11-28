// @ts-check
/**
 * Uses tracker: "once per round / turn / scene" counters on an actor, for talents that limit how often they work.
 *
 *   usesLeft(actor, 'opportunist')                        // 1 or 0
 *   await spendUse(actor, 'opportunist', { scope: 'round' }) // false when none was left
 *
 * The counters live in the actor flag `flags.sargas-cosmere-automations.uses` and are written through the relay, so a
 * player can spend a use on their own character and the GM client resets them: round start clears `round` and `turn`
 * uses, a turn start clears `turn` uses, a scene end clears everything (rules/uses.js). Outside a started combat
 * there are no rounds or turns to count, so round and turn uses are not limited there (a scene use always is).
 */
import { MODULE_HOOKS, MODULE_ID } from '../constants.js';
import { keysToClear, normalizeState, scopesClearedBy, spendEntry, usesLeft as leftIn } from '../rules/uses.js';
import { run as relayRun } from './relay.js';
import { inStartedCombat } from './stances.js';
import { error } from './log.js';

const FLAG = 'uses';

/** @param {any} actor */
const stateOf = (actor) => normalizeState(actor?.getFlag?.(MODULE_ID, FLAG));

/** Counters only mean something for round and turn uses while a combat runs. @param {any} actor @param {string} scope */
const tracked = (actor, scope) => scope === 'scene' || inStartedCombat(actor);

/**
 * Uses still available.
 * @param {any} actor
 * @param {string} key
 * @param {{ scope?: import('../rules/uses.js').UseScope, limit?: number }} [options]
 */
export function usesLeft(actor, key, { scope = 'round', limit = 1 } = {}) {
  if (!tracked(actor, scope)) return limit;
  return leftIn(stateOf(actor), key, limit);
}

/**
 * Spends one use.
 * @param {any} actor
 * @param {string} key Letters, digits, dashes and underscores.
 * @param {{ scope?: import('../rules/uses.js').UseScope, limit?: number }} [options]
 * @returns {Promise<boolean>} False when none was left (nothing is written).
 */
export async function spendUse(actor, key, { scope = 'round', limit = 1 } = {}) {
  if (!tracked(actor, scope)) return true;
  const entry = spendEntry(stateOf(actor), key, scope, limit);
  if (!entry) return false;
  const result = await relayRun('setFlag', { uuid: actor.uuid, scope: MODULE_ID, key: `${FLAG}.${key}`, value: entry });
  return result.ok;
}

/**
 * Gives a use back (an undone action). @param {any} actor @param {string} key
 */
export async function refundUse(actor, key) {
  const entry = stateOf(actor)[key];
  if (!entry) return;
  const value = entry.count > 1 ? { scope: entry.scope, count: entry.count - 1 } : null;
  await relayRun('setFlag', { uuid: actor.uuid, scope: MODULE_ID, key: `${FLAG}.${key}`, value });
}

/**
 * Forgets the uses a timing event ends, on the given actors.
 * @param {any[]} actors
 * @param {'roundStart' | 'turnStart' | 'sceneEnd'} event
 */
export async function clearUses(actors, event) {
  const scopes = scopesClearedBy(event);
  for (const actor of actors) {
    for (const key of keysToClear(actor?.getFlag?.(MODULE_ID, FLAG), scopes)) {
      await relayRun('setFlag', { uuid: actor.uuid, scope: MODULE_ID, key: `${FLAG}.${key}`, value: null });
    }
  }
}

/** Listens for the timing hooks (fired on the active GM client). Call once from the `init` hook. */
export function initUses() {
  /** @param {'roundStart' | 'turnStart' | 'sceneEnd'} event @param {any[]} actors */
  const clear = (event, actors) => clearUses(actors.filter(Boolean), event).catch((err) => error('Could not reset limited uses', err));
  Hooks.on(MODULE_HOOKS.roundStart, (/** @type {any} */ payload) => void clear('roundStart', payload?.actors ?? []));
  Hooks.on(MODULE_HOOKS.turnStart, (/** @type {any} */ payload) => void clear('turnStart', payload?.actor ? [payload.actor] : []));
  Hooks.on(MODULE_HOOKS.sceneEnd, (/** @type {any} */ payload) => void clear('sceneEnd', payload?.actors ?? []));
}
