// @ts-check
/**
 * Rules of the Hunter path (Handbook pp. 90-97) as pure functions. No Foundry globals.
 */

/** The marker kind (core/markers.js) a Hunter holds for their quarry. */
export const QUARRY = 'quarry';

/** The marker kind a Hunter holds for the ally their companion currently guards (Protective Bond). */
export const PROTECTING = 'protective-bond';

/** Skills that find or study a creature: Perception, Survival, Insight and Deduction. */
export const QUARRY_SKILLS = Object.freeze(['prc', 'sur', 'ins', 'ded']);

/** Action ids of Gain Advantage (the module and the system spell it differently). */
const GAIN_ADVANTAGE = Object.freeze(['gain_advantage', 'gain-advantage']);

/**
 * Is this the kind of test the quarry advantage covers: an attack, Gain Advantage, or a skill test that finds or studies?
 * @param {{ isAttack?: boolean, itemId?: string | null, skillId?: string | null }} test
 */
export function isQuarryTest({ isAttack, itemId, skillId }) {
  if (isAttack) return true;
  if (itemId && GAIN_ADVANTAGE.includes(itemId)) return true;
  return !!skillId && QUARRY_SKILLS.includes(skillId);
}

/**
 * Does the advantage against the quarry apply? The quarry must be among the test's targets and the test of a covered kind.
 * @param {{ isAttack?: boolean, itemId?: string | null, skillId?: string | null }} test
 * @param {Iterable<string>} targetUuids Actor uuids the roller has targeted.
 * @param {string | null | undefined} quarryUuid
 */
export function quarryAdvantage(test, targetUuids, quarryUuid) {
  return isQuarryTest(test) && targetsQuarry(targetUuids, quarryUuid);
}

/**
 * Is the quarry among the targets?
 * @param {Iterable<string>} targetUuids
 * @param {string | null | undefined} quarryUuid
 */
export function targetsQuarry(targetUuids, quarryUuid) {
  if (!quarryUuid) return false;
  for (const uuid of targetUuids) if (uuid === quarryUuid) return true;
  return false;
}

/**
 * Is a test one a character makes to sense a stealthy hunter: a Perception test?
 * @param {string | null | undefined} skillId
 */
export const isSensingTest = (skillId) => skillId === 'prc';

/** Stealth skill id. */
export const STEALTH = 'stl';

/** The marker kind a Hunter holds on themself while Steady Aim lasts. */
export const STEADY_AIM = 'steady-aim';

/** Cold Eyes: the focus recovered. */
export const COLD_EYES_FOCUS = 1;

/** Backstep: the focus the Disengage costs. */
export const BACKSTEP_COST = 2;

/** Swift Strikes: the focus the second Strike costs. */
export const SWIFT_STRIKES_COST = 1;

/** Pack Hunting: the focus the bonus costs. */
export const PACK_HUNTING_COST = 1;

/** Animal Bond: how close the companion must be, in feet, for the defense bonus. */
export const BOND_RANGE = 10;

/** Protective Bond: how far from the Hunter the guarded ally may be when the order is given, in feet. */
export const PROTECT_RANGE = 30;

/** Protective Bond: how close the companion stays to the ally for the bonus to move, in feet (center to center). */
export const PROTECT_REACH = 5;

/**
 * The rider dice Fatal Thrust adds: 4d4 at tiers 1 and 2, then two more dice per tier.
 * @param {number} tier
 * @returns {string}
 */
export function fatalThrustDice(tier) {
  const t = Math.trunc(Number(tier));
  const dice = !Number.isFinite(t) || t <= 2 ? 4 : Math.min(10, 2 * t);
  return `${dice}d4`;
}

/**
 * How many dice of a roll came up on their highest face. Only dice terms with results count; discarded results do not.
 * @param {Array<{ faces?: number, results?: Array<{ result: number, active?: boolean, discarded?: boolean }> }>} terms
 */
export function countMaxDice(terms) {
  let count = 0;
  for (const term of terms ?? []) {
    if (typeof term?.faces !== 'number' || !Array.isArray(term.results)) continue;
    for (const r of term.results) if (r.active !== false && !r.discarded && r.result === term.faces) count++;
  }
  return count;
}

/**
 * The injury roll penalty Fatal Thrust causes: 2 for every die that rolled its highest face.
 * @param {number} maxDice
 */
export const injuryPenalty = (maxDice) => 2 * Math.max(0, Math.trunc(maxDice) || 0);

/**
 * Does the item (or the weapon it strikes with) have the Discreet trait switched on?
 * @param {{ system?: { traits?: Record<string, { active?: boolean } | undefined> } } | null | undefined} weapon
 */
export const isDiscreet = (weapon) => weapon?.system?.traits?.discreet?.active === true;

/**
 * Does any of the weapons in hand have the Discreet trait?
 * @param {Iterable<{ type?: string, system?: { equipped?: boolean, traits?: Record<string, { active?: boolean } | undefined> } }>} items An actor's items.
 */
export function wieldsDiscreetWeapon(items) {
  for (const item of items ?? []) if (item?.type === 'weapon' && item.system?.equipped === true && isDiscreet(item)) return true;
  return false;
}

/**
 * Is this a ranged attack? Only an item that says so counts (a missing type is the system's default, melee).
 * @param {any} item
 */
export function isRangedAttack(item) {
  const type = item?.system?.attack?.type ?? item?.parent?.system?.attack?.type;
  return type === 'ranged';
}

/** What Sharp Eye can reveal about a target. */
export const SHARP_EYE_CHOICES = Object.freeze(['attribute', 'defense', 'hea', 'foc', 'inv']);

/**
 * The attribute ids with the lowest score (all of them when tied).
 * @param {Record<string, number | undefined>} scores Attribute id to score.
 * @returns {string[]}
 */
export function lowestOf(scores) {
  const entries = Object.entries(scores).filter(([, value]) => typeof value === 'number' && Number.isFinite(value));
  if (entries.length === 0) return [];
  const low = Math.min(...entries.map(([, value]) => /** @type {number} */ (value)));
  return entries.filter(([, value]) => value === low).map(([id]) => id);
}

/**
 * Has a resource lost more than half of its maximum? A resource with no maximum has not.
 * @param {number | null | undefined} value
 * @param {number | null | undefined} max
 */
export const lostMoreThanHalf = (value, max) => typeof value === 'number' && typeof max === 'number' && max > 0 && value < max / 2;

/**
 * Steady Aim: a ranged weapon's range after the increase of half (rounded down). A missing range stays missing.
 * @param {number | null | undefined} range
 */
export const steadierRange = (range) => (typeof range === 'number' && range > 0 ? range + Math.floor(range / 2) : null);

/** Animal Bond: each defense rises by this much. */
export const BOND_DEFENSE = 1;

/** Feral Connection: the companion's maximum health rises by this much per tier. */
export const FERAL_HEALTH_PER_TIER = 5;

/** Feral Connection: each of the companion's defenses rises by this much. */
export const FERAL_DEFENSE = 2;

/** Animal Bond's three defenses. */
export const DEFENSE_GROUPS = Object.freeze(['phy', 'cog', 'spi']);

/**
 * The extra maximum health Feral Connection gives the companion.
 * @param {number} tier
 */
export const feralHealth = (tier) => FERAL_HEALTH_PER_TIER * Math.max(0, Math.trunc(Number(tier)) || 0);

/**
 * Does the Hunter keep the Animal Bond defense bonus? Yes while the companion is close, unless it was sent to guard an ally and
 * is standing with that ally.
 * @param {{ companionNear: boolean, assigned: boolean, guardNear: boolean }} state
 */
export const hunterKeepsBond = ({ companionNear, assigned, guardNear }) => companionNear && !(assigned && guardNear);

/**
 * Does the guarded ally get the bonus? Only while the companion is standing with them.
 * @param {{ assigned: boolean, guardNear: boolean }} state
 */
export const allyGetsBond = ({ assigned, guardNear }) => assigned && guardNear;
