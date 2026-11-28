// @ts-check
/**
 * Keeps the managed effects of features that declare `effects` in step with each actor. On the active GM client only
 * (the writes go through the relay), debounced per actor, and idempotent: applying what already exists writes nothing,
 * so one change can safely set off a second pass.
 *
 * Runs when an actor's effects change (a status was added or removed, or another feature's effect came or went),
 * when its attributes or movement change (a halved movement rate depends on the current base), when a feature is
 * switched on, and once at startup.
 */
import { MODES, MODULE_HOOKS } from '../constants.js';
import { registry } from './registry.js';
import { allActors, applyEffect, findEffects, removeEffects } from './effects.js';
import { isActiveGM } from './env.js';
import { managedMeta } from '../rules/effect-changes.js';
import { warn } from './log.js';

/** Origin marker of the effects this service owns. */
export const SYNC_ORIGIN = 'sync';
const DELAY = 75;

/** @type {Map<string, ReturnType<typeof setTimeout>>} */
const timers = new Map();

/**
 * Brings one actor's synced effects to what the features want.
 * @param {any} actor
 */
export async function reconcileActor(actor) {
  for (const { feature, specs } of registry.effectsFor(actor)) {
    const keep = new Set();
    for (const spec of specs) {
      keep.add(spec.key ?? 'default');
      await applyEffect(actor, { ...spec, feature: feature.id, origin: SYNC_ORIGIN });
    }
    for (const existing of findEffects(actor, { feature: feature.id, origin: SYNC_ORIGIN })) {
      const key = managedMeta(existing.flags)?.key ?? 'default';
      if (!keep.has(key)) await removeEffects(actor, { feature: feature.id, origin: SYNC_ORIGIN, key });
    }
  }
}

/** Reconciles an actor shortly, once however many changes arrive. @param {any} actor */
export function scheduleReconcile(actor) {
  if (!actor?.uuid || !isActiveGM()) return;
  clearTimeout(timers.get(actor.uuid));
  timers.set(
    actor.uuid,
    setTimeout(() => {
      timers.delete(actor.uuid);
      reconcileActor(actor).catch((err) => warn(`Could not sync the effects of ${actor.name}`, err));
    }, DELAY),
  );
}

/** Reconciles every actor (startup, or a feature switched on). */
export function reconcileAll() {
  if (!isActiveGM()) return;
  for (const actor of allActors()) scheduleReconcile(actor);
}

/** @param {any} effect */
const actorOf = (effect) => (effect?.parent?.documentName === 'Actor' ? effect.parent : null);

/** Hooks the document events. Call once from the `init` hook. */
export function initStatusSync() {
  for (const hook of ['createActiveEffect', 'updateActiveEffect', 'deleteActiveEffect']) {
    Hooks.on(hook, (/** @type {any} */ effect) => scheduleReconcile(actorOf(effect)));
  }
  Hooks.on('updateActor', (/** @type {any} */ actor, /** @type {any} */ changes) => {
    if (changes?.system?.attributes || changes?.system?.movement) scheduleReconcile(actor);
  });
  Hooks.on(MODULE_HOOKS.modeChanged, (/** @type {string} */ _id, /** @type {string} */ to) => {
    if (to !== MODES.OFF) reconcileAll();
  });
  Hooks.once('ready', () => reconcileAll());
}
