// @ts-check
/**
 * Finds items on an actor by `type`, `system.id`, `system.power` and `system.modality`. Never by name:
 * names change with translations and house rules, ids do not.
 *
 * No Foundry globals: items and actors are read as plain objects (`actor.items` only has to be iterable),
 * so the same code runs in Foundry and in the unit tests.
 */
import { toCriteriaList } from '../rules/feature-descriptor.js';

/**
 * @typedef {import('../rules/feature-descriptor.js').MatchCriteria} MatchCriteria
 * @typedef {{ type?: string, system?: { id?: string, power?: string, modality?: string } }} ItemLike
 * @typedef {{ items?: Iterable<ItemLike> | null }} ActorLike
 */

const CRITERIA_KEYS = ['type', 'id', 'power', 'modality'];

/**
 * @param {unknown} expected a string or an array of strings
 * @param {unknown} actual
 */
function valueMatches(expected, actual) {
  if (typeof actual !== 'string') return false;
  return Array.isArray(expected) ? expected.includes(actual) : expected === actual;
}

/**
 * Does one item satisfy one criteria object? Every key present in `criteria` must match.
 * @param {ItemLike | null | undefined} item
 * @param {MatchCriteria} criteria
 */
export function itemMatches(item, criteria) {
  if (!item || !criteria) return false;
  // Fail closed: an empty criteria object, or one with a key we do not support (such as a name), matches nothing.
  const keys = Object.keys(criteria);
  if (keys.length === 0 || keys.some((key) => !CRITERIA_KEYS.includes(key))) return false;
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

/**
 * All items on the actor that satisfy `match`. With no restriction (null or empty) this is an empty list:
 * there is no particular item to point at. Use `actorHasMatch` to ask whether a feature applies to an actor.
 * @param {ActorLike | null | undefined} actor
 * @param {MatchCriteria | MatchCriteria[] | null | undefined} match
 * @returns {ItemLike[]}
 */
export function findItems(actor, match) {
  const list = toCriteriaList(match);
  if (list.length === 0 || !actor?.items) return [];
  return Array.from(actor.items).filter((item) => list.some((criteria) => itemMatches(item, criteria)));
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
 * Whether a feature with this `match` applies to the actor: always when `match` is empty, otherwise when the
 * actor owns at least one matching item.
 * @param {ActorLike | null | undefined} actor
 * @param {MatchCriteria | MatchCriteria[] | null | undefined} match
 */
export function actorHasMatch(actor, match) {
  if (toCriteriaList(match).length === 0) return true;
  return findItems(actor, match).length > 0;
}
