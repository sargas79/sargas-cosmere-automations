// @ts-check
/**
 * "Is this character infused with surge X?" as pure functions, over what sargas-cosmere-infusion stores. No Foundry globals.
 *
 * That module keeps each infusion on its caster (`flags.sargas-cosmere-infusion.infusions`): `{ id, surge, kind, targets: [{ uuid }] }`.
 * It also puts marker and sub-effects on targets, flagged `{ infusionId, casterUuid }`. A character counts as infused with a surge when
 * it is the caster of a `self` infusion of that surge, is listed among the targets of any infusion of it, or carries an effect that
 * points to one. Without that module a manual per-actor list stands in (see core/infusion-bridge.js).
 */
import { SURGE_KEYS } from './surges.js';

/** The flag (below this module's scope) on an actor that holds the manual list of surges it is infused with. */
export const MANUAL_FLAG = 'infused';

/**
 * @typedef {{ id?: string, surge?: string, kind?: string, targets?: Array<{ uuid?: string }> }} InfusionLike
 * @typedef {{ casterUuid: string, infusions: InfusionLike[] }} CasterInfusions One caster and what they hold.
 * @typedef {{ uuids: string[], effects?: Array<{ infusionId?: string, casterUuid?: string }> }} Subject
 *   `uuids`: the actor and its tokens; `effects`: the infusion references (marker or sub-effect flags) found on it.
 * @typedef {{ via: 'self' | 'target' | 'effect', surge: string, infusionId: string, casterUuid: string }} InfusionMatch
 */

/**
 * Every way the subject is infused (with one surge, or any when `surge` is omitted).
 * @param {CasterInfusions[]} casters
 * @param {Subject} subject
 * @param {string} [surge]
 * @returns {InfusionMatch[]}
 */
export function infusionMatches(casters, subject, surge) {
  /** @type {InfusionMatch[]} */
  const found = [];
  /** @param {InfusionMatch} match */
  const add = (match) => {
    if (!found.some((m) => m.infusionId === match.infusionId && m.casterUuid === match.casterUuid)) found.push(match);
  };
  const uuids = new Set(subject.uuids.filter((u) => typeof u === 'string' && u));
  for (const caster of casters ?? []) {
    for (const infusion of caster.infusions ?? []) {
      if (!infusion?.id || typeof infusion.surge !== 'string' || (surge && infusion.surge !== surge)) continue;
      const base = { surge: infusion.surge, infusionId: infusion.id, casterUuid: caster.casterUuid };
      if (infusion.kind === 'self' && uuids.has(caster.casterUuid)) add({ via: 'self', ...base });
      if ((infusion.targets ?? []).some((target) => target?.uuid && uuids.has(target.uuid))) add({ via: 'target', ...base });
      if ((subject.effects ?? []).some((ref) => ref?.infusionId === infusion.id && ref.casterUuid === caster.casterUuid)) add({ via: 'effect', ...base });
    }
  }
  return found;
}

/**
 * Is the subject infused with this surge?
 * @param {CasterInfusions[]} casters
 * @param {Subject} subject
 * @param {string} surge
 * @returns {boolean}
 */
export const isInfusedWith = (casters, subject, surge) => infusionMatches(casters, subject, surge).length > 0;

/**
 * The surges the subject is infused with, once each.
 * @param {CasterInfusions[]} casters
 * @param {Subject} subject
 * @returns {string[]}
 */
export const infusedSurges = (casters, subject) => [...new Set(infusionMatches(casters, subject).map((m) => m.surge))];

/**
 * The surge keys a stored manual value holds: known keys only, once each, in surge order.
 * @param {unknown} raw
 * @returns {string[]}
 */
export function normalizeManual(raw) {
  const list = Array.isArray(raw) ? raw : [];
  return SURGE_KEYS.filter((key) => list.includes(key));
}

/**
 * The manual list after switching one surge on or off.
 * @param {unknown} raw The stored list.
 * @param {string} surge
 * @param {boolean} on
 * @returns {string[]}
 */
export function withManual(raw, surge, on) {
  const rest = normalizeManual(raw).filter((key) => key !== surge);
  return normalizeManual(on ? [...rest, surge] : rest);
}
