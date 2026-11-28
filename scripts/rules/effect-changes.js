// @ts-check
/**
 * Pure building blocks for managed ActiveEffects: change entries, effect data, matching, diffing and stack maths.
 * No Foundry globals.
 *
 * Foundry v13 effect changes are `{ key, mode, value, priority? }` with `value` a string and `mode` a number
 * (the same numbers as `CONST.ACTIVE_EFFECT_MODES`). The cosmere-rpg effect class multiplies `value` by the effect's
 * `system.stacks` when `system.isStackable` is true, so a stackable effect carries the per-stack value.
 */
import { MODULE_ID } from '../constants.js';

/** Same numbers as `CONST.ACTIVE_EFFECT_MODES`. */
export const CHANGE_MODES = Object.freeze({
  CUSTOM: 0,
  MULTIPLY: 1,
  ADD: 2,
  DOWNGRADE: 3,
  UPGRADE: 4,
  OVERRIDE: 5,
});

/**
 * @typedef {{ key: string, mode: number, value: string, priority?: number }} EffectChange
 *
 * @typedef {Object} EffectSpec
 * @property {string} feature Feature id that owns the effect.
 * @property {string} origin What the effect comes from: an item uuid, or any stable string such as `actor`.
 * @property {string} [key] Tells several effects of one feature and origin apart. Default `default`.
 * @property {string} [name]
 * @property {string} [img]
 * @property {string} [description]
 * @property {EffectChange[]} [changes]
 * @property {string[]} [statuses] Status ids the effect carries.
 * @property {boolean} [disabled]
 * @property {boolean} [stackable] Use the system's `isStackable` / `stacks`.
 * @property {number} [stacks] Starting stack count for a stackable effect. Default 1.
 * @property {{ round: number, phase: string } | null} [expires] When the module's own timing should remove it (see rules/duration.js).
 * @property {Record<string, unknown>} [data] Extra JSON stored with the effect, for the feature's own use.
 */

/**
 * One effect change. `value` is turned into a string, as Foundry expects.
 * @param {string} key Path in the actor data, for example `system.attributes.str.bonus`.
 * @param {number} mode One of CHANGE_MODES.
 * @param {number | string} value
 * @param {number} [priority]
 * @returns {EffectChange}
 */
export function change(key, mode, value, priority) {
  /** @type {EffectChange} */
  const entry = { key, mode, value: String(value) };
  if (priority !== undefined) entry.priority = priority;
  return entry;
}

/** @param {string} key @param {number | string} value */
export const add = (key, value) => change(key, CHANGE_MODES.ADD, value);
/** @param {string} key @param {number | string} value */
export const override = (key, value) => change(key, CHANGE_MODES.OVERRIDE, value);
/** @param {string} key @param {number | string} value */
export const multiply = (key, value) => change(key, CHANGE_MODES.MULTIPLY, value);
/** @param {string} key @param {number | string} value */
export const upgrade = (key, value) => change(key, CHANGE_MODES.UPGRADE, value);
/** @param {string} key @param {number | string} value */
export const downgrade = (key, value) => change(key, CHANGE_MODES.DOWNGRADE, value);

/**
 * A canonical, sorted copy of a change list, so two lists can be compared.
 * @param {EffectChange[] | undefined | null} list
 * @returns {EffectChange[]}
 */
export function normalizeChanges(list) {
  return (list ?? [])
    .map((entry) => change(entry.key, Number(entry.mode), entry.value, entry.priority))
    .sort((a, b) => a.key.localeCompare(b.key) || a.mode - b.mode || a.value.localeCompare(b.value));
}

/**
 * @param {EffectChange[] | undefined | null} a
 * @param {EffectChange[] | undefined | null} b
 */
export function changesEqual(a, b) {
  return JSON.stringify(normalizeChanges(a)) === JSON.stringify(normalizeChanges(b));
}

/** Whether `origin` looks like a Foundry uuid, so it can fill the effect's own `origin` field. @param {string} origin */
function isUuidLike(origin) {
  return /^(Actor|Item|Scene|Compendium|Token)\./.test(origin);
}

/**
 * Effect data ready for `createEmbeddedDocuments('ActiveEffect', [data])`, flagged so the module can find it again.
 * @param {EffectSpec} spec
 */
export function buildEffectData(spec) {
  const key = spec.key ?? 'default';
  /** @type {Record<string, any>} */
  const data = {
    name: spec.name ?? spec.feature,
    changes: normalizeChanges(spec.changes),
    disabled: spec.disabled ?? false,
    statuses: [...(spec.statuses ?? [])],
    flags: {
      [MODULE_ID]: {
        effect: {
          feature: spec.feature,
          origin: spec.origin,
          key,
          expires: spec.expires ?? null,
          data: spec.data ?? null,
        },
      },
    },
  };
  if (spec.img) data.img = spec.img;
  if (spec.description) data.description = spec.description;
  if (isUuidLike(spec.origin)) data.origin = spec.origin;
  if (spec.stackable) {
    data.system = { isStackable: true, stacks: Math.max(1, spec.stacks ?? 1) };
  }
  return data;
}

/**
 * The module's marker on an effect (`effect.flags`), or null for effects it does not manage.
 * @param {any} flags
 * @returns {{ feature: string, origin: string, key: string, expires?: any, data?: any } | null}
 */
export function managedMeta(flags) {
  const meta = flags?.[MODULE_ID]?.effect;
  return meta && typeof meta.feature === 'string' && meta.feature ? meta : null;
}

/**
 * Does a managed marker satisfy a filter? Omitted filter keys match anything.
 * @param {ReturnType<typeof managedMeta>} meta
 * @param {{ feature?: string, origin?: string, key?: string }} filter
 */
export function matchesFilter(meta, filter) {
  if (!meta) return false;
  if (filter.feature !== undefined && meta.feature !== filter.feature) return false;
  if (filter.origin !== undefined && meta.origin !== filter.origin) return false;
  if (filter.key !== undefined && (meta.key ?? 'default') !== filter.key) return false;
  return true;
}

/**
 * Compares the effect that exists with the effect the feature wants and returns only what must be updated,
 * as dotted keys for `effect.update`, or null when nothing differs. This is what makes applying twice a no-op.
 * @param {{ name?: string, img?: string, description?: string, disabled?: boolean, changes?: EffectChange[], statuses?: Iterable<string>, flags?: any, system?: { isStackable?: boolean, stacks?: number | null } }} existing
 * @param {ReturnType<typeof buildEffectData>} desired
 * @param {{ keepStacks?: boolean }} [options] `keepStacks`: leave an existing stack count alone (used when re-applying).
 * @returns {Record<string, unknown> | null}
 */
export function effectDiff(existing, desired, options = {}) {
  /** @type {Record<string, unknown>} */
  const diff = {};
  if (desired.name !== existing.name) diff.name = desired.name;
  if (desired.img !== undefined && desired.img !== existing.img) diff.img = desired.img;
  if (desired.description !== undefined && desired.description !== existing.description) diff.description = desired.description;
  if (desired.disabled !== !!existing.disabled) diff.disabled = desired.disabled;
  if (!changesEqual(existing.changes, desired.changes)) diff.changes = desired.changes;

  const had = [...(existing.statuses ?? [])].sort();
  const want = [...desired.statuses].sort();
  if (JSON.stringify(had) !== JSON.stringify(want)) diff.statuses = desired.statuses;

  const meta = managedMeta(existing.flags);
  const wantMeta = desired.flags[MODULE_ID].effect;
  if (JSON.stringify(meta?.expires ?? null) !== JSON.stringify(wantMeta.expires)) diff[`flags.${MODULE_ID}.effect.expires`] = wantMeta.expires;
  if (JSON.stringify(meta?.data ?? null) !== JSON.stringify(wantMeta.data)) diff[`flags.${MODULE_ID}.effect.data`] = wantMeta.data;

  if (desired.system) {
    if (!existing.system?.isStackable) diff['system.isStackable'] = true;
    if (!options.keepStacks && existing.system?.stacks !== desired.system.stacks) diff['system.stacks'] = desired.system.stacks;
  }
  return Object.keys(diff).length ? diff : null;
}

/**
 * Stack count after adding `delta`, never below 0 and never above `max` when given.
 * @param {number | null | undefined} current A missing count means 1, as in the system.
 * @param {number} delta
 * @param {number} [max]
 */
export function nextStacks(current, delta, max) {
  const base = current ?? 1;
  const next = Math.max(0, base + delta);
  return max === undefined ? next : Math.min(max, next);
}
