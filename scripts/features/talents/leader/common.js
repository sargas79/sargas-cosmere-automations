// @ts-check
/** Helpers the Leader talents share. */
import { isAlly } from '../../../core/allies.js';
import { distanceBetween } from '../../../core/plot-die.js';
import { inReach } from '../../../rules/allies.js';
import { authorityFactor, decisiveRange } from '../../../rules/leader.js';
import { hasActiveTalent } from '../shared.js';

export { skillRank, targetedActors } from '../shared.js';

/** Authority's multiplier for this Leader (2 with the talent on, else 1). @param {any} actor */
export const factorOf = (actor) => authorityFactor(hasActiveTalent(actor, 'talent.authority'));

/** Feet Decisive Command reaches for this Leader. @param {any} actor */
export const rangeOf = (actor) => decisiveRange(factorOf(actor));

/**
 * Is an ally of the Leader within reach of them?
 * @param {any} leader @param {any} ally
 */
export const inCommand = (leader, ally) => isAlly(leader, ally) && inReach(distanceBetween(leader, ally), rangeOf(leader));
