// @ts-check
/**
 * Pure validation for the GM relay: what a player is allowed to ask the GM client to write.
 * The GM client re-checks every request with these functions before touching a document, so a modified client
 * cannot use the relay for anything outside this list. No Foundry globals.
 */
import { MODULE_ID } from '../constants.js';

/** Actor paths the relay may write, as patterns on the dotted path. */
const ACTOR_PATHS = [
  // Anything this module stores under its own flag scope (including `-=key` deletions).
  new RegExp(`^flags\\.${MODULE_ID.replace(/[.-]/g, '\\$&')}(\\.|$)`),
  // Current resource values: health, focus, Investiture.
  /^system\.resources\.(hea|foc|inv)\.value$/,
];

/** Effect fields the relay may update. */
const EFFECT_PATHS = [
  /^(name|img|description|disabled|origin|transfer)$/,
  /^(changes|statuses)$/,
  /^duration(\.[A-Za-z]+)?$/,
  /^system\.(stacks|isStackable)$/,
  new RegExp(`^flags\\.${MODULE_ID.replace(/[.-]/g, '\\$&')}(\\.|$)`),
];

/** Document types the relay may set module flags on. */
export const FLAG_DOCUMENT_TYPES = ['Actor', 'Item', 'ActiveEffect', 'ChatMessage', 'Combat'];

/**
 * Turns a nested object into `{ 'a.b.c': value }`. Arrays and non-plain values are kept whole.
 * @param {unknown} value
 * @param {string} [prefix]
 * @param {Record<string, unknown>} [out]
 * @returns {Record<string, unknown>}
 */
export function flatten(value, prefix = '', out = {}) {
  if (value && typeof value === 'object' && !Array.isArray(value) && Object.getPrototypeOf(value) === Object.prototype) {
    const entries = Object.entries(value);
    if (entries.length === 0 && prefix) out[prefix] = {};
    for (const [key, inner] of entries) flatten(inner, prefix ? `${prefix}.${key}` : key, out);
  } else if (prefix) {
    out[prefix] = value;
  }
  return out;
}

/**
 * Checks a set of changes against a list of allowed path patterns.
 * @param {unknown} changes Nested or dotted-key object.
 * @param {RegExp[]} allowed
 * @returns {{ ok: true, changes: Record<string, unknown> } | { ok: false, rejected: string[] }}
 */
function checkPaths(changes, allowed) {
  if (!changes || typeof changes !== 'object' || Array.isArray(changes)) return { ok: false, rejected: ['(not an object)'] };
  const flat = flatten(changes);
  const paths = Object.keys(flat);
  if (paths.length === 0) return { ok: false, rejected: ['(empty)'] };
  const rejected = paths.filter((path) => !allowed.some((pattern) => pattern.test(path)));
  return rejected.length ? { ok: false, rejected } : { ok: true, changes: flat };
}

/** @param {unknown} changes */
export function checkActorChanges(changes) {
  const result = checkPaths(changes, ACTOR_PATHS);
  if (!result.ok) return result;
  // Resource values must be non-negative whole numbers.
  const bad = Object.entries(result.changes)
    .filter(([path, value]) => path.startsWith('system.resources.') && !(Number.isInteger(value) && /** @type {number} */ (value) >= 0))
    .map(([path]) => path);
  return bad.length ? { ok: false, rejected: bad } : result;
}

/** @param {unknown} changes */
export function checkEffectChanges(changes) {
  const result = checkPaths(changes, EFFECT_PATHS);
  if (!result.ok) return result;
  // Effect changes, when replaced, may only target system data.
  const list = result.changes.changes;
  if (list !== undefined) {
    const valid = Array.isArray(list) && list.every((c) => c && typeof c.key === 'string' && c.key.startsWith('system.'));
    if (!valid) return { ok: false, rejected: ['changes'] };
  }
  return result;
}

/**
 * Is this ActiveEffect data (or an effect's flags) one this module manages?
 * @param {unknown} flags The `flags` object of an effect (or effect data).
 */
export function hasManagedFlag(flags) {
  const scoped = /** @type {any} */ (flags)?.[MODULE_ID]?.effect;
  return !!scoped && typeof scoped.feature === 'string' && scoped.feature.length > 0;
}

/**
 * @param {unknown} data ActiveEffect creation data.
 * @returns {string | null} A problem, or null when the data may be created through the relay.
 */
export function checkEffectCreateData(data) {
  if (!data || typeof data !== 'object' || Array.isArray(data)) return 'effect data must be an object';
  const d = /** @type {Record<string, any>} */ (data);
  if (!hasManagedFlag(d.flags)) return 'only effects flagged as managed by this module may be created';
  if (d.changes !== undefined && !Array.isArray(d.changes)) return 'changes must be an array';
  for (const change of d.changes ?? []) {
    if (!change || typeof change.key !== 'string' || !change.key.startsWith('system.')) return 'effect changes may only target system data';
  }
  return null;
}

/**
 * @param {unknown} instances Damage instances: `[{ amount, type? }]`.
 * @returns {string | null}
 */
export function checkDamageInstances(instances) {
  if (!Array.isArray(instances) || instances.length === 0) return 'instances must be a non-empty array';
  if (instances.length > 20) return 'too many damage instances';
  for (const instance of instances) {
    if (!instance || typeof instance !== 'object') return 'each instance must be an object';
    if (typeof instance.amount !== 'number' || !Number.isFinite(instance.amount) || instance.amount < 0 || instance.amount > 1000) {
      return 'amount must be a number between 0 and 1000';
    }
    if (instance.type !== undefined && (typeof instance.type !== 'string' || !/^[a-z_]+$/.test(instance.type))) return 'type must be a damage type id';
  }
  return null;
}

/** @param {unknown} statusId */
export function isStatusId(statusId) {
  return typeof statusId === 'string' && /^[a-z][a-z0-9_-]*$/.test(statusId);
}

/**
 * Only this module's flag scope may be written, with a plain dotted key.
 * @param {unknown} scope
 * @param {unknown} key
 * @returns {string | null}
 */
export function checkFlagTarget(scope, key) {
  if (scope !== MODULE_ID) return `flags may only be written in the "${MODULE_ID}" scope`;
  if (typeof key !== 'string' || !/^[A-Za-z0-9_-]+(\.[A-Za-z0-9_-]+)*$/.test(key)) return 'flag key must be a dotted path';
  return null;
}

/** @param {unknown} uuid */
export function isUuid(uuid) {
  return typeof uuid === 'string' && /^[A-Za-z0-9_.-]+$/.test(uuid) && uuid.length < 200;
}

/**
 * Where a relay request runs.
 * - `local`: the user may do it themselves (or is the GM).
 * - `gm`: ask the active GM client.
 * - `no-gm`: the user can not do it and no GM is online.
 * @param {{ canRunLocally: boolean, isGM: boolean, hasActiveGM: boolean }} input
 * @returns {'local' | 'gm' | 'no-gm'}
 */
export function chooseRoute({ canRunLocally, isGM, hasActiveGM }) {
  if (canRunLocally || isGM) return 'local';
  return hasActiveGM ? 'gm' : 'no-gm';
}
