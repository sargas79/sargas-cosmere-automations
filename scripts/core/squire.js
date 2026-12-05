// @ts-check
/**
 * Squire link: ties a squire to the Radiant who took them (the Take Squire talent), and records which surges were shared.
 *
 *   await setSquire(radiant, squire, ['grv'])   // the squire's flag now points to the Radiant
 *   getSquireLink(squire)                        // { radiant: uuid, surges: ['grv'] } or null
 *   radiantOf(squire)                            // the Radiant actor, or null
 *   squiresOf(radiant)                           // [squire, ...]
 *   squireSpace(radiant)                         // { count, max, full, over } against the Ideals spoken
 *   radiantHolder(actor, owns)                   // the actor whose talents apply: itself, or the Radiant when it is a squire
 *
 * The link is the squire's actor flag `flags.sargas-cosmere-automations.squire`, written through the relay (the squire may belong
 * to another player or the GM). A squire gets no Radiant talents of their own, so a feature that needs the Radiant's talents asks
 * `radiantHolder` with a test for the talent. The rules are in rules/squire.js.
 */
import { MODULE_ID } from '../constants.js';
import { matchFor } from '../data/handbook-ids.js';
import { IDEALS, idealLevel } from '../rules/radiant.js';
import { SQUIRE_FLAG, canTakeSquire, grantableSurges, normalizeLink, squireRoom as roomFor } from '../rules/squire.js';
import { allActors } from './effects.js';
import { run as relayRun } from './relay.js';
import { scheduleReconcile } from './status-sync.js';
import { radiantSurges } from './surges.js';

/** Goal `system.id` by Ideal number. @type {Record<number, string>} */
const GOAL_IDS = Object.fromEntries(IDEALS.map(({ level, goal }) => [level, matchFor(goal).id]));

/** The highest Ideal a character has spoken (0 to 4), from their completed goals. @param {any} actor */
export const spokenIdeal = (actor) => idealLevel(Array.from(actor?.items ?? []), GOAL_IDS);

/** The stored link of a squire, or null. @param {any} squire @returns {import('../rules/squire.js').SquireLink | null} */
export const getSquireLink = (squire) => normalizeLink(squire?.getFlag?.(MODULE_ID, SQUIRE_FLAG));

/**
 * The Radiant a squire serves, or null (no link, or the Radiant is gone).
 * @param {any} squire
 * @returns {any | null}
 */
export function radiantOf(squire) {
  const link = getSquireLink(squire);
  return link ? (fromUuidSync(link.radiant, { strict: false }) ?? null) : null;
}

/**
 * The squires of a Radiant.
 * @param {any} radiant
 * @returns {any[]}
 */
export function squiresOf(radiant) {
  if (!radiant?.uuid) return [];
  return allActors().filter((actor) => actor.uuid !== radiant.uuid && getSquireLink(actor)?.radiant === radiant.uuid);
}

/**
 * The surges a squire was given.
 * @param {any} squire
 * @returns {string[]}
 */
export const squireSurges = (squire) => getSquireLink(squire)?.surges ?? [];

/**
 * How many squires a Radiant has against what their Ideal allows.
 * @param {any} radiant
 * @param {{ minIdeal?: number }} [options] `minIdeal`: an Ideal the Radiant is known to have spoken even when no goal item says so (Take Squire needs the Third).
 * @returns {{ count: number, max: number, full: boolean, over: boolean }}
 */
export function squireSpace(radiant, { minIdeal = 0 } = {}) {
  const count = squiresOf(radiant).length;
  return { count, ...roomFor({ count, ideal: Math.max(spokenIdeal(radiant), minIdeal) }) };
}

/**
 * Makes an actor the squire of a Radiant (replacing any earlier link). Surges the Radiant does not have are dropped.
 * @param {any} radiant
 * @param {any} squire
 * @param {string[]} [surges] The surges to share.
 * @returns {Promise<boolean>}
 */
export async function setSquire(radiant, squire, surges = []) {
  if (!canTakeSquire(radiant, squire, { squireIsRadiant: radiantSurges(squire).length > 0 })) return false;
  const value = { radiant: radiant.uuid, surges: grantableSurges(surges, radiantSurges(radiant)) };
  return (await relayRun('setFlag', { uuid: squire.uuid, scope: MODULE_ID, key: SQUIRE_FLAG, value })).ok;
}

/** Ends a squire's link. @param {any} squire @returns {Promise<boolean>} */
export async function clearSquire(squire) {
  if (!squire?.uuid) return false;
  return (await relayRun('setFlag', { uuid: squire.uuid, scope: MODULE_ID, key: SQUIRE_FLAG, value: null })).ok;
}

/**
 * The actor whose talents count for this actor: the actor itself when `owns` says it has the talent, otherwise the Radiant it
 * serves when that one does. Null when neither.
 * @param {any} actor
 * @param {(actor: any) => boolean} owns Test for the talent, for example `(a) => hasActiveTalent(a, 'talent.invested')`.
 * @returns {any | null}
 */
export function radiantHolder(actor, owns) {
  if (!actor) return null;
  if (owns(actor)) return actor;
  const radiant = radiantOf(actor);
  return radiant && owns(radiant) ? radiant : null;
}

/** Keeps the effects of a squire (and its Radiant) current when the link changes. Call once from the `init` hook. */
export function initSquire() {
  Hooks.on('updateActor', (/** @type {any} */ actor, /** @type {any} */ changes) => {
    if (changes?.flags?.[MODULE_ID]?.[SQUIRE_FLAG] === undefined) return;
    scheduleReconcile(actor);
    const radiant = radiantOf(actor);
    if (radiant) scheduleReconcile(radiant);
  });
}
