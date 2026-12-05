// @ts-check
/** Helpers the Envoy talents share. */
import { hasActiveTalent, skillRank } from '../shared.js';

export { skillRank, targetedActors } from '../shared.js';

/**
 * How many extra targets the actor may pay for: Practiced Oratory's Persuasion ranks, or none without it.
 * @param {any} actor
 */
export const extraTargetAllowance = (actor) => (hasActiveTalent(actor, 'talent.practiced-oratory') ? skillRank(actor, 'prs') : 0);
