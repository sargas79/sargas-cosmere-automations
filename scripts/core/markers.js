// @ts-check
/**
 * Actor markers: relationships stored on the holder, such as "knows this character's motivation" or, for later talents,
 * a quarry or a pacified enemy.
 *
 *   await setMarker(spy, 'motivation-known', guard, { scope: 'scene' })
 *   hasMarker(spy, 'motivation-known', guard)          // true until the scene ends
 *   await clearMarker(spy, 'motivation-known', guard)
 *
 * The list of one kind is the actor flag `flags.sargas-cosmere-automations.markers.<kind>` (rules/markers.js), written
 * through the relay so the owner of the holder can set it. `scene` markers are forgotten when the scene ends; `duration`
 * markers carry an expiry (rules/duration.js) and are forgotten when the timing hooks reach it. Both sweeps run on the
 * active GM client.
 */
import { MODULE_HOOKS, MODULE_ID } from '../constants.js';
import { afterEvent, afterSceneEnd, hasMarker as listHasMarker, normalizeMarkers, withMarker, withoutMarker } from '../rules/markers.js';
import { run as relayRun } from './relay.js';
import { error } from './log.js';

const FLAG = 'markers';

/** @param {any} actor @param {string} kind */
const listOf = (actor, kind) => actor?.getFlag?.(MODULE_ID, `${FLAG}.${kind}`);

/** @param {any} actor @param {string} kind @param {import('../rules/markers.js').Marker[]} value */
const write = (actor, kind, value) => relayRun('setFlag', { uuid: actor.uuid, scope: MODULE_ID, key: `${FLAG}.${kind}`, value });

/**
 * Does the holder carry this marker for the target?
 * @param {any} holder
 * @param {string} kind
 * @param {any} target An actor (or anything with a `uuid`).
 */
export function hasMarker(holder, kind, target) {
  return !!target?.uuid && listHasMarker(listOf(holder, kind), target.uuid);
}

/**
 * Every target the holder has this marker for, as actor uuids.
 * @param {any} holder @param {string} kind
 */
export function markedTargets(holder, kind) {
  return normalizeMarkers(listOf(holder, kind)).map((m) => m.target);
}

/**
 * The data a marker of this kind carries for the target, or null when there is no such marker.
 * @param {any} holder @param {string} kind @param {any} target
 */
export function markerData(holder, kind, target) {
  if (!target?.uuid) return null;
  const found = normalizeMarkers(listOf(holder, kind)).find((m) => m.target === target.uuid);
  return found ? (found.data ?? {}) : null;
}

/**
 * Puts a marker on the holder for a target (replacing an existing one for the same target).
 * @param {any} holder
 * @param {string} kind Letters, digits, dashes and underscores.
 * @param {any} target
 * @param {{ scope?: 'scene' | 'duration', expires?: import('../rules/duration.js').Expiry | null, data?: Record<string, string | number | boolean> }} [options] Default scope `scene`.
 */
export async function setMarker(holder, kind, target, { scope = 'scene', expires = null, data } = {}) {
  if (!holder?.uuid || !target?.uuid) return false;
  const marker = { target: target.uuid, scope, ...(expires ? { expires } : {}), ...(data ? { data } : {}) };
  return (await write(holder, kind, withMarker(listOf(holder, kind), marker))).ok;
}

/** @param {any} holder @param {string} kind @param {any} target */
export async function clearMarker(holder, kind, target) {
  if (!holder?.uuid || !target?.uuid) return false;
  return (await write(holder, kind, withoutMarker(listOf(holder, kind), target.uuid))).ok;
}

/**
 * Rewrites every marker list of the given actors through a filter, only where it changes something.
 * @param {any[]} actors
 * @param {(list: unknown) => import('../rules/markers.js').Marker[]} filter
 */
async function sweep(actors, filter) {
  for (const actor of actors) {
    const all = actor?.getFlag?.(MODULE_ID, FLAG);
    if (!all || typeof all !== 'object') continue;
    for (const [kind, raw] of Object.entries(all)) {
      const before = normalizeMarkers(raw);
      const after = filter(raw);
      if (after.length !== before.length) await write(actor, kind, after);
    }
  }
}

/** Listens for the timing hooks (fired on the active GM client). Call once from the `init` hook. */
export function initMarkers() {
  /** @param {Promise<void>} promise */
  const guard = (promise) => promise.catch((err) => error('Could not clear actor markers', err));
  Hooks.on(MODULE_HOOKS.sceneEnd, (/** @type {any} */ payload) => void guard(sweep(payload?.actors ?? [], afterSceneEnd)));
  Hooks.on(MODULE_HOOKS.phaseStart, (/** @type {any} */ payload) => {
    const event = /** @type {import('../rules/duration.js').TimingEvent} */ ({ type: 'phaseStart', round: payload.round, phase: payload.phase });
    void guard(sweep(payload?.combatActors ?? [], (list) => afterEvent(list, event)));
  });
  for (const type of /** @type {const} */ (['turnStart', 'turnEnd'])) {
    Hooks.on(MODULE_HOOKS[type], (/** @type {any} */ payload) => {
      if (!payload?.actor) return;
      const event = /** @type {import('../rules/duration.js').TimingEvent} */ ({ type, round: payload.round });
      void guard(sweep([payload.actor], (list) => afterEvent(list, event)));
    });
  }
}
