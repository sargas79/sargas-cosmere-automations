// @ts-check
/**
 * Elsecaller facts as pure functions (Handbook pp. 150-152 for the order, pp. 235-239 for its surges). No Foundry globals.
 */

/** The surge keys of Transformation and Transportation. */
export const TRANSFORMATION = 'trs';
export const TRANSPORTATION = 'trp';

/** The Deduction skill. */
export const DEDUCTION = 'ded';

/** Skills whose tests may be made to look into the Cognitive Realm: the roll dialog offers the advantage on these. */
export const PEERING_SKILLS = Object.freeze([TRANSFORMATION, TRANSPORTATION]);

/** Id of the roll dialog switch that turns on the advantage for peering between realms. */
export const PEERING_TOGGLE = 'elsecaller-peering';

/**
 * The roll modifier Elsecaller's Perspicacity gives to one test, or null. Advantage needs at least 1 Investiture. It applies to a
 * Deduction test and to a test made as part of a reaction; a test of Transformation or Transportation gets it only when the player
 * switches on peering in the roll dialog (the module cannot tell a peering test from an ordinary Soulcast or Transport test).
 * A test that qualifies several ways still has one advantage.
 * @param {{ investiture: number, skillId?: string | null, reaction?: boolean }} test
 * @param {{ label: string, peeringLabel: string }} labels
 * @returns {{ advantage: true, label: string, optional?: { id: string, label: string, defaultOff: true } } | null}
 */
export function perspicacityMod({ investiture, skillId, reaction }, { label, peeringLabel }) {
  if (!(Number(investiture) >= 1)) return null;
  if (reaction === true || skillId === DEDUCTION) return { advantage: true, label };
  if (skillId && PEERING_SKILLS.includes(skillId)) return { advantage: true, label, optional: { id: PEERING_TOGGLE, label: peeringLabel, defaultOff: true } };
  return null;
}
