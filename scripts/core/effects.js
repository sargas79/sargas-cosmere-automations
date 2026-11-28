// @ts-check
/**
 * Managed ActiveEffects. A feature creates effects through this service and the module can always find, update and
 * remove them again: every effect carries `flags.sargas-cosmere-automations.effect = { feature, origin, key }`.
 *
 * - Idempotent: applying the same (feature, origin, key) twice updates or leaves the one effect, never duplicates it.
 * - Writes go through the GM relay, so a player can put an effect on an enemy.
 * - Stackable effects use the system's own `system.isStackable` and `system.stacks` (the system multiplies every
 *   change value by the stack count). For the system's stackable status effects there are `*StatusStacks` helpers.
 * - When a feature is switched to Off, the active GM removes all of that feature's effects.
 * - An effect with an `expires` marker (rules/duration.js) is removed when the module's timing hooks say it has run out.
 */
import { MODES, MODULE_HOOKS, MODULE_ID } from '../constants.js';
import { run as relayRun } from './relay.js';
import { isActiveGM } from './env.js';
import { warn } from './log.js';
import { buildEffectData, effectDiff, managedMeta, matchesFilter, nextStacks } from '../rules/effect-changes.js';
import { hasExpired } from '../rules/duration.js';

/**
 * @typedef {import('../rules/effect-changes.js').EffectSpec} EffectSpec
 * @typedef {{ ok: boolean, action: 'created' | 'updated' | 'unchanged' | 'removed' | 'none', id?: string, effect?: any, stacks?: number, error?: string }} EffectResult
 */

/** Runs one task at a time per key, so two quick applies of the same effect cannot both create it. @type {Map<string, Promise<unknown>>} */
const chains = new Map();

/**
 * @template T
 * @param {string} key
 * @param {() => Promise<T>} task
 * @returns {Promise<T>}
 */
function serialized(key, task) {
  const previous = chains.get(key) ?? Promise.resolve();
  const next = previous.then(task, task);
  chains.set(key, next.catch(() => {}));
  return next;
}

/**
 * @template T
 * @param {() => T} read
 * @param {number} [timeout]
 * @returns {Promise<T | null>}
 */
async function waitFor(read, timeout = 2000) {
  const end = Date.now() + timeout;
  do {
    const value = read();
    if (value) return value;
    await new Promise((resolve) => setTimeout(resolve, 50));
  } while (Date.now() < end);
  return null;
}

/**
 * Managed effects on an actor that match the filter. Omitted filter keys match anything.
 * @param {any} actor
 * @param {{ feature?: string, origin?: string, key?: string }} [filter]
 * @returns {any[]}
 */
export function findEffects(actor, filter = {}) {
  return Array.from(actor?.effects ?? []).filter((/** @type {any} */ effect) => matchesFilter(managedMeta(effect.flags), filter));
}

/** @param {any} effect @returns {Promise<boolean>} */
async function removeOne(effect) {
  const result = await relayRun('deleteEffect', { effectUuid: effect.uuid });
  return result.ok;
}

/**
 * Creates the effect, or updates the existing one to match. Safe to call again and again.
 * @param {any} actor
 * @param {EffectSpec} spec
 * @returns {Promise<EffectResult>}
 */
export function applyEffect(actor, spec) {
  const data = buildEffectData(spec);
  const meta = data.flags[MODULE_ID].effect;
  const filter = { feature: spec.feature, origin: spec.origin, key: meta.key };
  return serialized(`${actor.uuid}|${filter.feature}|${filter.origin}|${filter.key}`, async () => {
    const [primary, ...duplicates] = findEffects(actor, filter);
    for (const duplicate of duplicates) await removeOne(duplicate);

    if (primary) {
      const diff = effectDiff(primary, data, { keepStacks: !!spec.stackable && spec.stacks === undefined });
      if (!diff) return { ok: true, action: 'unchanged', id: primary.id, effect: primary };
      const result = await relayRun('updateEffect', { effectUuid: primary.uuid, changes: diff });
      return { ok: result.ok, action: 'updated', id: primary.id, effect: primary, error: result.error };
    }

    const result = await relayRun('createEffect', { actorUuid: actor.uuid, data });
    const id = result.result?.id;
    return { ok: result.ok, action: 'created', id, effect: id ? (actor.effects.get(id) ?? null) : null, error: result.error };
  });
}

/**
 * Removes the managed effects that match the filter.
 * @param {any} actor
 * @param {{ feature?: string, origin?: string, key?: string }} filter
 * @returns {Promise<number>} How many were removed.
 */
export async function removeEffects(actor, filter) {
  let removed = 0;
  for (const effect of findEffects(actor, filter)) {
    if (await removeOne(effect)) removed++;
  }
  return removed;
}

/* --- Stacks on managed effects --- */

/**
 * Adds `delta` stacks to a managed stackable effect, creating it when missing and removing it at 0.
 * @param {any} actor
 * @param {EffectSpec} spec
 * @param {number} delta
 * @param {{ max?: number }} [options]
 * @returns {Promise<EffectResult>}
 */
export function adjustStacks(actor, spec, delta, options = {}) {
  const key = spec.key ?? 'default';
  const filter = { feature: spec.feature, origin: spec.origin, key };
  return serialized(`${actor.uuid}|${filter.feature}|${filter.origin}|${key}|stacks`, async () => {
    const [existing] = findEffects(actor, filter);
    if (!existing) {
      if (delta <= 0) return { ok: true, action: 'none', stacks: 0 };
      const stacks = nextStacks(0, delta, options.max);
      return { ...(await applyEffect(actor, { ...spec, stackable: true, stacks })), stacks };
    }
    const stacks = nextStacks(existing.system?.stacks, delta, options.max);
    if (stacks === 0) {
      const ok = await removeOne(existing);
      return { ok, action: 'removed', id: existing.id, stacks: 0 };
    }
    const result = await relayRun('updateEffect', { effectUuid: existing.uuid, changes: { 'system.isStackable': true, 'system.stacks': stacks } });
    return { ok: result.ok, action: 'updated', id: existing.id, effect: existing, stacks, error: result.error };
  });
}

/**
 * Sets the stack count of a managed stackable effect exactly.
 * @param {any} actor
 * @param {EffectSpec} spec
 * @param {number} count
 * @param {{ max?: number }} [options]
 */
export function setStacks(actor, spec, count, options = {}) {
  const [existing] = findEffects(actor, { feature: spec.feature, origin: spec.origin, key: spec.key ?? 'default' });
  const current = existing ? (existing.system?.stacks ?? 1) : 0;
  return adjustStacks(actor, spec, count - current, options);
}

/* --- Stacks on the system's own status effects --- */

/** The effect that carries a status on the actor, if any. @param {any} actor @param {string} statusId */
function statusEffect(actor, statusId) {
  return Array.from(actor?.effects ?? []).find((/** @type {any} */ effect) => effect.statuses?.has(statusId)) ?? null;
}

/**
 * Stack count of a status on the actor: 0 when absent, 1 for a status without a count.
 * @param {any} actor
 * @param {string} statusId
 */
export function getStatusStacks(actor, statusId) {
  const effect = /** @type {any} */ (statusEffect(actor, statusId));
  return effect ? (effect.system?.stacks ?? 1) : 0;
}

/**
 * Adds `delta` stacks of a stackable status (such as Exhausted), switching the status on or off as needed.
 * @param {any} actor
 * @param {string} statusId
 * @param {number} delta
 * @param {{ max?: number }} [options]
 * @returns {Promise<EffectResult>}
 */
export function adjustStatusStacks(actor, statusId, delta, options = {}) {
  return serialized(`${actor.uuid}|status|${statusId}`, async () => {
    const current = getStatusStacks(actor, statusId);
    // Not nextStacks(): that treats a missing count as 1, but here 0 really means "no such status".
    const wanted = Math.max(0, Math.min(options.max ?? Infinity, current + delta));
    if (wanted === current) return { ok: true, action: 'none', stacks: current };

    if (wanted === 0) {
      const result = await relayRun('toggleStatus', { actorUuid: actor.uuid, statusId, active: false });
      return { ok: result.ok, action: 'removed', stacks: 0, error: result.error };
    }

    const stackable = CONFIG.statusEffects.find((/** @type {any} */ s) => s.id === statusId)?.system?.isStackable;
    if (wanted > 1 && !stackable) return { ok: false, action: 'none', stacks: current, error: 'not-stackable' };

    if (current === 0) {
      const toggled = await relayRun('toggleStatus', { actorUuid: actor.uuid, statusId, active: true });
      if (!toggled.ok) return { ok: false, action: 'none', stacks: 0, error: toggled.error };
      if (wanted === 1) return { ok: true, action: 'created', stacks: 1 };
    }

    const effect = /** @type {any} */ (await waitFor(() => statusEffect(actor, statusId)));
    if (!effect) return { ok: false, action: 'none', stacks: current, error: 'status effect did not appear' };
    const result = await relayRun('updateEffect', { effectUuid: effect.uuid, changes: { 'system.isStackable': true, 'system.stacks': wanted } });
    return { ok: result.ok, action: current === 0 ? 'created' : 'updated', id: effect.id, stacks: wanted, error: result.error };
  });
}

/* --- Switching a feature off --- */

/** Every actor in the world, plus the actors of unlinked tokens on any scene. */
export function allActors() {
  /** @type {Map<string, any>} */
  const actors = new Map();
  for (const actor of game.actors) actors.set(actor.uuid, actor);
  for (const scene of game.scenes) {
    for (const token of scene.tokens) {
      if (!token.actorLink && token.actor) actors.set(token.actor.uuid, token.actor);
    }
  }
  return [...actors.values()];
}

/**
 * Removes every managed effect a feature created, on every actor. GM only.
 * @param {string} featureId
 * @returns {Promise<number>}
 */
export async function removeFeatureEffects(featureId) {
  let removed = 0;
  for (const actor of allActors()) removed += await removeEffects(actor, { feature: featureId });
  return removed;
}

/* --- Expiry --- */

/**
 * Removes the managed effects, on the given actors, whose `expires` marker the timing event has reached.
 * @param {any[]} actors
 * @param {import('../rules/duration.js').TimingEvent} event
 * @returns {Promise<number>} How many were removed.
 */
export async function sweepExpired(actors, event) {
  let removed = 0;
  for (const actor of actors) {
    for (const effect of findEffects(actor)) {
      const expires = managedMeta(effect.flags)?.expires;
      if (expires && hasExpired(expires, event) && (await removeOne(effect))) removed++;
    }
  }
  return removed;
}

/** Listens for features being switched off and for timing events that end effects. Call once from the `init` hook. */
export function initEffects() {
  Hooks.on(MODULE_HOOKS.phaseStart, (/** @type {any} */ payload) => {
    sweepExpired(payload.combatActors ?? [], { type: 'phaseStart', round: payload.round, phase: payload.phase }).catch((err) => warn('Could not remove expired effects', err));
  });
  Hooks.on(MODULE_HOOKS.turnStart, (/** @type {any} */ payload) => {
    if (!payload.actor) return;
    sweepExpired([payload.actor], { type: 'turnStart', round: payload.round }).catch((err) => warn('Could not remove expired effects', err));
  });
  Hooks.on(MODULE_HOOKS.turnEnd, (/** @type {any} */ payload) => {
    if (!payload.actor) return;
    sweepExpired([payload.actor], { type: 'turnEnd', round: payload.round }).catch((err) => warn('Could not remove expired effects', err));
  });

  Hooks.on(MODULE_HOOKS.sceneEnd, (/** @type {any} */ payload) => {
    sweepExpired(payload?.actors ?? [], { type: 'sceneEnd' }).catch((err) => warn('Could not remove expired effects', err));
  });

  Hooks.on(MODULE_HOOKS.modeChanged, (/** @type {string} */ featureId, /** @type {string} */ to) => {
    if (to !== MODES.OFF || !isActiveGM()) return;
    removeFeatureEffects(featureId).catch((err) => warn(`Could not remove the effects of "${featureId}"`, err));
  });
}
