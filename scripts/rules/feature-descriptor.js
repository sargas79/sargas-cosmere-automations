// @ts-check
/**
 * Validation and normalisation of feature descriptors (the shape is described in PLAN.md section 2).
 * Pure: no Foundry globals, so the registry can be tested in plain Node.
 */

/**
 * @typedef {'auto' | 'prompt' | 'off'} Mode
 *
 * @typedef {Object} MatchCriteria One item an actor must own. Every key present must match.
 * @property {string} [type] Item type, e.g. `talent`.
 * @property {string | string[]} [id] `system.id`; an array means any of.
 * @property {string | string[]} [power] `system.power`.
 * @property {string | string[]} [modality] `system.modality`, e.g. `stance`.
 * @property {string | string[]} [status] A status id such as `prone`: the actor must have it. Alone it needs no item; mixed with item keys, both must hold.
 *
 * @typedef {Object} FeatureDescriptor
 * @property {string} id Unique, e.g. `stance.vigilant-stance`.
 * @property {string} group Menu group, e.g. `stances` or `talents.agent`.
 * @property {MatchCriteria | MatchCriteria[] | null} [match] The actor must own an item matching one of these. Omit for features that apply to every actor.
 * @property {Mode} [defaultMode] `prompt` when omitted.
 * @property {string[]} [skipIf] Module ids; the feature is skipped while one of them is active.
 * @property {'actor' | 'item'} [hookSubject] `item`: for item hooks, the hook's own item must match. `actor`: the actor merely owns a match.
 * @property {string} [labelKey] Language key for the menu label.
 * @property {Record<string, Function>} [hooks] Handlers keyed by hook key (see core/registry.js).
 * @property {Function} [rollMods] `(ctx) => modifier | modifier[]` for the roller.
 * @property {Function} [targetRollMods] `(ctx) => modifier | modifier[]` when this actor is targeted by a d20 test (attack or not; `ctx.isAttack` tells).
 * @property {Array<unknown> | Function} [effects] Managed effects that exist while the feature applies to an actor: a list of
 *   effect specs, or `(ctx) => spec | spec[]` (`key`, `name`, `changes`, `statuses`, `data`; `feature` and `origin` are filled in).
 *   core/status-sync.js keeps them in step with the actor and removes them when the feature stops applying.
 * @property {Function} [consumptionMods] `(ctx) => { resource, delta, label? } | Array` changing what an item use costs in the consume dialog.
 * @property {Function} [ignoresConditions] `(ctx) => statusId | statusId[]` conditions the character ignores while the feature applies (see core/condition-ignore.js).
 * @property {Function} [plotDieActions] `(ctx) => action | action[]` buttons on roll cards that have a plot die (see core/plot-die.js).
 */

const MODES = ['auto', 'prompt', 'off'];
const MATCH_KEYS = ['type', 'id', 'power', 'modality', 'status'];
const ID_PATTERN = /^[a-z0-9][a-z0-9._-]*$/;

/**
 * @param {unknown} value
 * @returns {boolean}
 */
function isStringOrStrings(value) {
  if (typeof value === 'string') return value.length > 0;
  return Array.isArray(value) && value.length > 0 && value.every((v) => typeof v === 'string' && v.length > 0);
}

/**
 * Turns `match` into a list of criteria objects (an empty list means "applies to every actor").
 * @param {unknown} match
 * @returns {MatchCriteria[]}
 */
export function toCriteriaList(match) {
  if (match == null) return [];
  const list = Array.isArray(match) ? match : [match];
  return /** @type {MatchCriteria[]} */ (list);
}

/**
 * Checks a descriptor and returns every problem found (empty list = valid).
 * @param {unknown} descriptor
 * @param {{ knownHooks?: string[] }} [options] When given, hook keys outside this list are errors.
 * @returns {string[]}
 */
export function validateDescriptor(descriptor, options = {}) {
  /** @type {string[]} */
  const errors = [];
  if (!descriptor || typeof descriptor !== 'object') return ['descriptor must be an object'];
  const d = /** @type {Record<string, unknown>} */ (descriptor);

  if (typeof d.id !== 'string' || !ID_PATTERN.test(d.id)) errors.push('id must be lowercase letters, digits, dots, dashes or underscores');
  if (typeof d.group !== 'string' || !d.group) errors.push('group must be a non-empty string');
  if (d.defaultMode !== undefined && !MODES.includes(/** @type {string} */ (d.defaultMode))) errors.push('defaultMode must be auto, prompt or off');
  if (d.hookSubject !== undefined && d.hookSubject !== 'actor' && d.hookSubject !== 'item') errors.push('hookSubject must be actor or item');

  if (d.skipIf !== undefined && !(Array.isArray(d.skipIf) && d.skipIf.every((m) => typeof m === 'string'))) {
    errors.push('skipIf must be an array of module ids');
  }

  for (const criteria of toCriteriaList(d.match)) {
    if (!criteria || typeof criteria !== 'object' || Array.isArray(criteria)) {
      errors.push('match entries must be objects');
      continue;
    }
    for (const [key, value] of Object.entries(criteria)) {
      if (!MATCH_KEYS.includes(key)) {
        errors.push(`match.${key} is not allowed: items are matched by type, id, power and modality, and actors by status, never by name`);
      } else if (!isStringOrStrings(value)) {
        errors.push(`match.${key} must be a non-empty string or array of strings`);
      }
    }
    if (Object.keys(criteria).length === 0) errors.push('a match entry needs at least one key');
  }

  if (d.hooks !== undefined) {
    if (!d.hooks || typeof d.hooks !== 'object' || Array.isArray(d.hooks)) {
      errors.push('hooks must be an object');
    } else {
      for (const [key, handler] of Object.entries(d.hooks)) {
        if (typeof handler !== 'function') errors.push(`hooks.${key} must be a function`);
        if (options.knownHooks && !options.knownHooks.includes(key)) errors.push(`hooks.${key} is not a hook this module dispatches`);
      }
    }
  }
  if (d.effects !== undefined && typeof d.effects !== 'function' && !Array.isArray(d.effects)) errors.push('effects must be a list or a function');
  for (const key of ['rollMods', 'targetRollMods', 'consumptionMods', 'plotDieActions', 'ignoresConditions']) {
    if (d[key] !== undefined && typeof d[key] !== 'function') errors.push(`${key} must be a function`);
  }
  return errors;
}

/**
 * Fills defaults. Call only on a descriptor that passed `validateDescriptor`.
 * @param {FeatureDescriptor} descriptor
 * @returns {Readonly<FeatureDescriptor & { defaultMode: Mode, skipIf: string[], hooks: Record<string, Function>, hookSubject: 'actor' | 'item', labelKey: string }>}
 */
export function normalizeDescriptor(descriptor) {
  return Object.freeze({
    ...descriptor,
    defaultMode: descriptor.defaultMode ?? 'prompt',
    skipIf: [...(descriptor.skipIf ?? [])],
    hooks: { ...(descriptor.hooks ?? {}) },
    hookSubject: descriptor.hookSubject ?? 'actor',
    labelKey: descriptor.labelKey ?? `SARGAS_CA.Features.${descriptor.id}`,
  });
}
