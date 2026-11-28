// @ts-check
/**
 * Rules of the Investigator specialty (Handbook pp. 77-78) as pure functions. No Foundry globals.
 *
 * Get 'Em Talking marks a target as "motivation known"; Sleuth's Instincts and Close the Case read that marker.
 */

/** The marker kind (core/markers.js) for "I know this character's motivation". */
export const MOTIVATION_KNOWN = 'motivation-known';

/** Attributes whose tests are cognitive: Intellect and Willpower. */
export const COGNITIVE_ATTRIBUTES = Object.freeze(['int', 'wil']);

/** @param {string | null | undefined} attributeId */
export const isCognitiveAttribute = (attributeId) => typeof attributeId === 'string' && COGNITIVE_ATTRIBUTES.includes(attributeId);

/**
 * Sleuth's Instincts: advantage on a cognitive test when every targeted character's motivation is known.
 * @param {{ attributeId?: string | null, targets?: any[] }} test
 * @param {(target: any) => boolean} knows Whether the character knows the target's motivation.
 * @param {string} label
 * @returns {{ advantage: true, label: string } | null}
 */
export function sleuthMod({ attributeId, targets = [] }, knows, label) {
  if (!isCognitiveAttribute(attributeId) || targets.length === 0) return null;
  return targets.every(knows) ? { advantage: true, label } : null;
}

/**
 * Close the Case: its Deduction test has advantage when the target's motivation is known and disadvantage when it is not.
 * Only a single target is judged, since the talent works on one character.
 * @param {{ targets?: any[] }} test
 * @param {(target: any) => boolean} knows
 * @param {string} label
 * @returns {{ advantage: true, label: string } | { disadvantage: true, label: string } | null}
 */
export function closeTheCaseMod({ targets = [] }, knows, label) {
  if (targets.length !== 1) return null;
  return knows(targets[0]) ? { advantage: true, label } : { disadvantage: true, label };
}

/**
 * Should a resolved test against a target offer Focused (Gather Evidence)? The test must be cognitive, succeed, and be
 * against another character.
 * @param {{ attributeId?: string | null, outcome: string, actorUuid?: string, targetUuid?: string }} test
 */
export function gathersEvidence({ attributeId, outcome, actorUuid, targetUuid }) {
  return outcome === 'hit' && isCognitiveAttribute(attributeId) && !!targetUuid && targetUuid !== actorUuid;
}
