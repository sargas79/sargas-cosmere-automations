// @ts-check
/**
 * Rules of the Leader path (Handbook pp. 98-105) as pure functions. No Foundry globals.
 * The command die itself is in rules/command-die.js.
 */

/** Feet within which Decisive Command reaches an ally. */
export const DECISIVE_RANGE = 20;

/** What Authority multiplies: the range and the number of allies of the Leader's talents. */
export const AUTHORITY_FACTOR = 2;

/** Focus Decisive Command costs (the action's own cost; Combat Coordination pays it again only after a hit). */
export const DECISIVE_COST = 1;

/** Focus Synchronized Assault costs (the action's own cost). */
export const ASSAULT_COST = 2;

/** Extra movement Relentless March gives, in feet. */
export const MARCH_BONUS = 10;

/** The uses-tracker key of Resilient Hero (once per scene). */
export const RESILIENT_USE = 'resilient-hero';

/** The marker kind an enemy holds for the Leader whose Valiant Intervention landed: it tests at a disadvantage against that Leader's allies. */
export const VALIANT_BY = 'valiant-by';

/** The marker kind an enemy holds for the Leader whose Tactical Ploy landed: its next cognitive or spiritual test is at a disadvantage (one test). */
export const PLOYED_BY = 'ployed-by';

/** Attributes whose tests are cognitive or spiritual. */
export const MIND_ATTRIBUTES = Object.freeze(['int', 'wil', 'awa', 'pre']);

/** Is this a cognitive or spiritual test? @param {string | null | undefined} attributeId */
export const isMindTest = (attributeId) => !!attributeId && MIND_ATTRIBUTES.includes(attributeId);

/**
 * Authority's multiplier for a Leader.
 * @param {boolean} hasAuthority
 */
export const authorityFactor = (hasAuthority) => (hasAuthority ? AUTHORITY_FACTOR : 1);

/** The reach of Decisive Command. @param {number} factor */
export const decisiveRange = (factor) => DECISIVE_RANGE * Math.max(1, factor);

/**
 * How many of the requested allies a Leader talent may use.
 * @param {{ requested: number, factor: number, base?: number }} input `base`: how many it affects without Authority (default 1).
 * @returns {{ count: number, ignored: number }}
 */
export function planAllies({ requested, factor, base = 1 }) {
  const asked = Math.max(0, Math.trunc(requested) || 0);
  const allowed = Math.max(0, Math.trunc(base) || 0) * Math.max(1, factor);
  const count = Math.min(asked, allowed);
  return { count, ignored: asked - count };
}

/**
 * Focus the Decisive Command of Combat Coordination costs: the usual 1 after a Strike that hit, nothing after one that did not.
 * @param {'hit' | 'miss' | 'graze'} outcome
 */
export const coordinationCost = (outcome) => (outcome === 'hit' ? DECISIVE_COST : 0);

/**
 * Resilient Hero: the damage to apply instead when this damage would take health to 0, so health ends at the Athletics modifier.
 * @param {{ health: number, calculated: number, athletics: number }} input
 * @returns {number | null} The new damage, or null when the talent has nothing to change (health stays above 0, no real damage, or no modifier to set).
 */
export function resilientDamage({ health, calculated, athletics }) {
  const hp = Math.trunc(Number(health));
  const dmg = Math.trunc(Number(calculated));
  const mod = Math.trunc(Number(athletics));
  if (!(hp > 0) || !(dmg > 0) || !(mod > 0)) return null;
  if (hp - dmg > 0) return null;
  return hp - mod;
}

/**
 * Did a damage application take a character from some health down to 0? (`dealt` is what the system reports.)
 * @param {{ health: number, dealt?: number }} input `health`: health now.
 */
export const droppedToZero = ({ health, dealt }) => Number(health) === 0 && Number(dealt) > 0;

/**
 * Does a Valiant Intervention marker make this test a disadvantage? The tester holds markers for Leaders; one counts when any
 * target of the test is an ally of that Leader.
 * @param {{ leaders: string[], targets: Array<{ uuid: string }>, isAllyOf: (leaderUuid: string, targetUuid: string) => boolean }} test
 */
export function valiantApplies({ leaders, targets, isAllyOf }) {
  return leaders.some((leader) => targets.some((target) => isAllyOf(leader, target.uuid)));
}

/**
 * How many allies Synchronized Assault names: up to the Leadership ranks after a success, one after a failure. Authority doubles it.
 * @param {{ success: boolean, leadershipRanks: number, factor: number }} input
 */
export function assaultAllies({ success, leadershipRanks, factor }) {
  const base = success ? Math.max(1, Math.trunc(leadershipRanks) || 0) : 1;
  return base * Math.max(1, factor);
}
