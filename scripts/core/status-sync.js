// @ts-check
/**
 * Keeps the managed effects of features that declare `effects` in step with each actor. On the active GM client only
 * (the writes go through the relay), debounced per actor, and idempotent: applying what already exists writes nothing,
 * so one change can safely set off a second pass.
 *
 * Runs when an actor's effects change (a status was added or removed, or another feature's effect came or went),
 * when its attributes, movement or level change (a halved movement rate depends on the current base, Hardy on the level), when its active mode
 * (stance) changes, when an item is added or removed, when a feature is switched on, and once at startup.
 */
import { MODES, MODULE_HOOKS, MODULE_ID, SYSTEM_ID } from '../constants.js';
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

/** The actor an effect acts on: its parent actor, or the actor that owns the item the effect sits on (stance effects). @param {any} effect */
const actorOf = (effect) => (effect?.parent?.documentName === 'Actor' ? effect.parent : (effect?.parent?.documentName === 'Item' ? (effect.parent.actor ?? null) : null));

/** Did an update change which mode (stance, singer form) is active? @param {any} changes */
export const changesMode = (changes) => changes?.flags?.[SYSTEM_ID]?.mode !== undefined;

/** Hooks the document events. Call once from the `init` hook. */
export function initStatusSync() {
  for (const hook of ['createActiveEffect', 'updateActiveEffect', 'deleteActiveEffect']) {
    Hooks.on(hook, (/** @type {any} */ effect) => scheduleReconcile(actorOf(effect)));
  }
  Hooks.on('updateActor', (/** @type {any} */ actor, /** @type {any} */ changes) => {
    if (changes?.system?.attributes || changes?.system?.movement || changes?.system?.level !== undefined || changes?.flags?.[MODULE_ID]?.outfit !== undefined || changesMode(changes)) scheduleReconcile(actor);
  });
  // An item came or went (a stance talent learned or removed): features matching it start or stop applying.
  for (const hook of ['createItem', 'deleteItem']) {
    Hooks.on(hook, (/** @type {any} */ item) => scheduleReconcile(item?.parent?.documentName === 'Actor' ? item.parent : null));
  }
  // Worn armor changed (equipped, or a trait switched): features that read the outfit start or stop applying.
  Hooks.on('updateItem', (/** @type {any} */ item, /** @type {any} */ changes) => {
    if (item?.type === 'armor' && (changes?.system?.equipped !== undefined || changes?.system?.traits || changes?.system?.expertise !== undefined)) {
      scheduleReconcile(item.parent?.documentName === 'Actor' ? item.parent : null);
    }
  });
  Hooks.on(MODULE_HOOKS.modeChanged, (/** @type {string} */ _id, /** @type {string} */ to) => {
    if (to !== MODES.OFF) reconcileAll();
  });
  Hooks.once('ready', () => reconcileAll());
}
