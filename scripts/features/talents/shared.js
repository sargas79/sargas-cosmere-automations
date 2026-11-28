// @ts-check
/** Helpers the talent features share. */
import { actorHasMatch, findItem } from '../../core/match.js';
import { registry } from '../../core/registry.js';
import { matchFor } from '../../data/handbook-ids.js';
import { coveredKeys, dropCovered } from '../../rules/stances.js';

/** @param {string} key @param {Record<string, string | number>} [data] */
export const t = (key, data) => (data ? game.i18n.format(key, data) : game.i18n.localize(key));

/**
 * Is the talent's automation switched on (and not skipped), and does the actor own the talent? Talent feature ids are
 * the Handbook keys, so `talent.opportunist` is both.
 * @param {any} actor
 * @param {string} handbookKey Key in data/handbook-ids.js, for example `talent.opportunist`.
 */
export function hasActiveTalent(actor, handbookKey) {
  const feature = registry.get(handbookKey);
  return !!feature && registry.isActive(feature) && actorHasMatch(actor, matchFor(handbookKey));
}

/** The first talent item the actor owns for a Handbook key. @param {any} actor @param {string} handbookKey */
export const talentItem = (actor, handbookKey) => findItem(actor, matchFor(handbookKey));

/**
 * Drops from managed effect specs every change the talent's own item already provides, so a bonus the Handbook item
 * ships is not counted twice. Items the talent grants are not linked to it in the data, so only the talent's own effects
 * are looked at.
 * @template {{ changes?: import('../../rules/stances.js').ChangeLike[] }} S
 * @param {any} ctx A feature handler context (`ctx.matched` holds the talent item).
 * @param {S[]} specs
 * @returns {S[]}
 */
export function dropProvidedChanges(ctx, specs) {
  const effects = (ctx.matched ?? []).flatMap((/** @type {any} */ item) => Array.from(item?.effects ?? []));
  return dropCovered(specs, coveredKeys(effects));
}
