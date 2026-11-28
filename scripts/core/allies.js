// @ts-check
/**
 * Finding allies on the current scene. Sides come from token dispositions (rules/allies.js); distances are measured between
 * tokens in scene units (feet in a Cosmere scene), as the Watchful Eye check does (core/plot-die.js).
 */
import { areAllies, inReach } from '../rules/allies.js';
import { distanceBetween } from './plot-die.js';

/** The token of an actor on the current scene. @param {any} actor */
const tokenOf = (actor) => actor?.getActiveTokens?.()[0] ?? null;

/** Every actor with a token on the current scene, once. @returns {any[]} */
export function sceneActors() {
  const seen = new Set();
  /** @type {any[]} */
  const actors = [];
  for (const token of canvas?.scene?.tokens ?? []) {
    const actor = /** @type {any} */ (token).actor;
    if (actor && !seen.has(actor.uuid)) {
      seen.add(actor.uuid);
      actors.push(actor);
    }
  }
  return actors;
}

/**
 * Are two actors on the same side?
 * @param {any} a @param {any} b
 */
export function isAlly(a, b) {
  if (!a || !b || a.uuid === b.uuid) return false;
  return areAllies({ aDisposition: tokenOf(a)?.document?.disposition, bDisposition: tokenOf(b)?.document?.disposition, aType: a.type, bType: b.type });
}

/**
 * The allies of an actor on the scene, optionally only those within a reach of another actor.
 * @param {any} actor Whose allies.
 * @param {{ within?: number | null, of?: any }} [options] `within`: feet; `of`: measure from this actor instead (default `actor`).
 * @returns {any[]}
 */
export function alliesOf(actor, { within = null, of = actor } = {}) {
  return sceneActors().filter((other) => isAlly(actor, other) && inReach(distanceBetween(of, other), within));
}
