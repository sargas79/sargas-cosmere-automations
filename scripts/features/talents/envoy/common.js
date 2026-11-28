// @ts-check
/** Helpers the Envoy talents share. */
import { hasActiveTalent } from '../shared.js';

/** Ranks the actor has in a skill. @param {any} actor @param {string} skillId */
export const skillRank = (actor, skillId) => Math.max(0, Math.trunc(Number(actor?.system?.skills?.[skillId]?.rank ?? 0)) || 0);

/** The characters the current user has targeted, once each. @returns {any[]} */
export function targetedActors() {
  /** @type {Map<string, any>} */
  const found = new Map();
  for (const token of game.user?.targets ?? []) {
    const actor = /** @type {any} */ (token).actor;
    if (actor?.uuid) found.set(actor.uuid, actor);
  }
  return [...found.values()];
}

/**
 * How many extra targets the actor may pay for: Practiced Oratory's Persuasion ranks, or none without it.
 * @param {any} actor
 */
export const extraTargetAllowance = (actor) => (hasActiveTalent(actor, 'talent.practiced-oratory') ? skillRank(actor, 'prs') : 0);
