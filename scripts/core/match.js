// @ts-check
/**
 * Finds items on an actor by `type`, `system.id`, `system.power` and `system.modality`, and checks actor statuses.
 * Never by name: names change with translations and house rules, ids do not.
 *
 * No Foundry globals: items and actors are read as plain objects (`actor.items` only has to be iterable,
 * `actor.statuses` a Set), so the same code runs in Foundry and in the unit tests.
 */
import { toCriteriaList } from '../rules/feature-descriptor.js';

/**
 * @typedef {import('../rules/feature-descriptor.js').MatchCriteria} MatchCriteria
 * @typedef {{ type?: string, system?: { id?: string, power?: string, modality?: string } }} ItemLike
 * @typedef {{ items?: Iterable<ItemLike> | null, statuses?: any, effects?: Iterable<any> | null }} ActorLike
 */

const ITEM_KEYS = ['type', 'id', 'power', 'modality'];
const CRITERIA_KEYS = [...ITEM_KEYS, 'status'];

/**
 * @param {unknown} expected a string or an array of strings
 * @param {unknown} actual
 */
function valueMatches(expected, actual) {
  if (typeof actual !== 'string') return false;
  return Array.isArray(expected) ? expected.includes(actual) : expected === actual;
}

/** @param {any} criteria */
const hasItemKeys = (criteria) => ITEM_KEYS.some((key) => criteria[key] !== undefined);

/** Fails closed: empty criteria, or one with an unsupported key (such as a name), is invalid. @param {any} criteria */
function validCriteria(criteria) {
  if (!criteria || typeof criteria !== 'object') return false;
  const keys = Object.keys(criteria);
  return keys.length > 0 && keys.every((key) => CRITERIA_KEYS.includes(key));
}

/**
 * Does one item satisfy the item keys of one criteria object? A `status` key is about the actor and is ignored
 * here; criteria with no item keys (status only) match no item.
 * @param {ItemLike | null | undefined} item
 * @param {MatchCriteria} criteria
 */
export function itemMatches(item, criteria) {
  if (!item || !validCriteria(criteria) || !hasItemKeys(criteria)) return false;
  if (criteria.type !== undefined && !valueMatches(criteria.type, item.type)) return false;
  if (criteria.id !== undefined && !valueMatches(criteria.id, item.system?.id)) return false;
  if (criteria.power !== undefined && !valueMatches(criteria.power, item.system?.power)) return false;
  if (criteria.modality !== undefined && !valueMatches(criteria.modality, item.system?.modality)) return false;
  return true;
}

/**
 * Does an item satisfy a `match` value (one criteria object, a list meaning "any of", or nothing)?
 * Nothing (null, undefined, empty list) places no restriction and matches.
 * @param {ItemLike | null | undefined} item
 * @param {MatchCriteria | MatchCriteria[] | null | undefined} match
 */
export function itemMatchesAny(item, match) {
  const list = toCriteriaList(match);
  if (list.length === 0) return true;
  return list.some((criteria) => itemMatches(item, criteria));
}

/** @param {any} actor @param {string} id */
function hasStatus(actor, id) {
  const statuses = actor?.statuses;
  if (!statuses) return false;
  return typeof statuses.has === 'function' ? statuses.has(id) : Array.isArray(statuses) && statuses.includes(id);
}

/** @param {any} criteria @returns {string[]} */
const statusIds = (criteria) => (criteria.status === undefined ? [] : Array.isArray(criteria.status) ? criteria.status : [criteria.status]);

/** The status part of a criteria object (true when it has none). @param {any} actor @param {any} criteria */
function statusHolds(actor, criteria) {
  if (criteria.status === undefined) return true;
  return statusIds(criteria).some((id) => hasStatus(actor, id));
}

/** @param {ActorLike | null | undefined} actor @param {any} criteria */
function itemsFor(actor, criteria) {
  if (!hasItemKeys(criteria) || !actor?.items) return [];
  return Array.from(actor.items).filter((item) => itemMatches(item, criteria));
}

/**
 * Does the actor satisfy one criteria object: the status (if any) and an item (if item keys are present)?
 * @param {ActorLike | null | undefined} actor
 * @param {any} criteria
 */
function criteriaHoldFor(actor, criteria) {
  if (!validCriteria(criteria) || !statusHolds(actor, criteria)) return false;
  return hasItemKeys(criteria) ? itemsFor(actor, criteria).length > 0 : true;
}

/**
 * All items on the actor that satisfy `match` (a status in the same criteria must hold too). With no restriction
 * this is an empty list: there is no particular item to point at. Use `actorHasMatch` to ask whether a feature
 * applies to an actor.
 * @param {ActorLike | null | undefined} actor
 * @param {MatchCriteria | MatchCriteria[] | null | undefined} match
 * @returns {ItemLike[]}
 */
export function findItems(actor, match) {
  /** @type {Set<ItemLike>} */
  const found = new Set();
  for (const criteria of toCriteriaList(match)) {
    if (!validCriteria(criteria) || !statusHolds(actor, criteria)) continue;
    for (const item of itemsFor(actor, criteria)) found.add(item);
  }
  return [...found];
}

/**
 * The status effects (ActiveEffects that are not disabled) behind the statuses `match` asks for, so a feature can
 * read `system.stacks` and this module's flags. Only criteria that hold for the actor contribute.
 * @param {ActorLike | null | undefined} actor
 * @param {MatchCriteria | MatchCriteria[] | null | undefined} match
 * @returns {any[]}
 */
export function findStatusEffects(actor, match) {
  /** @type {Set<any>} */
  const found = new Set();
  for (const criteria of toCriteriaList(match)) {
    if (criteria?.status === undefined || !criteriaHoldFor(actor, criteria)) continue;
    const ids = statusIds(criteria);
    for (const effect of Array.from(actor?.effects ?? [])) {
      if (!effect.disabled && ids.some((id) => effect.statuses?.has?.(id))) found.add(effect);
    }
  }
  return [...found];
}

/**
 * Matching items followed by matching status effects: what `ctx.matched` holds.
 * @param {ActorLike | null | undefined} actor
 * @param {MatchCriteria | MatchCriteria[] | null | undefined} match
 */
export function findMatched(actor, match) {
  return [...findItems(actor, match), ...findStatusEffects(actor, match)];
}

/**
 * The first matching item, or undefined.
 * @param {ActorLike | null | undefined} actor
 * @param {MatchCriteria | MatchCriteria[] | null | undefined} match
 */
export function findItem(actor, match) {
  return findItems(actor, match)[0];
}

/**
 * Whether a feature with this `match` applies to the actor: always when `match` is empty, otherwise when at least
 * one criteria object holds (its status is present and, if it names item keys, a matching item is owned).
 * @param {ActorLike | null | undefined} actor
 * @param {MatchCriteria | MatchCriteria[] | null | undefined} match
 */
export function actorHasMatch(actor, match) {
  const list = toCriteriaList(match);
  if (list.length === 0) return true;
  return list.some((criteria) => criteriaHoldFor(actor, criteria));
}
