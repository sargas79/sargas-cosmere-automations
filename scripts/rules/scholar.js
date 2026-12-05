// @ts-check
/**
 * Rules of the Scholar path (Handbook pp. 107-113) as pure functions. No Foundry globals.
 */

/* --- Erudition --- */

/** Extra Erudition picks the talents that widen it give, and the attribute groups they open. */
const SKILL_GROUP_BY_TALENT = Object.freeze({ mindAndBody: 'phy', emotionalIntelligence: 'spi' });

/**
 * What the Erudition-widening talents add on top of the system's defaults (two skills and one expertise).
 * @param {{ deepStudy?: boolean, mindAndBody?: boolean, emotionalIntelligence?: boolean }} owned
 * @returns {{ skills: number, expertises: number, groups: string[] }}
 */
export function eruditionBonuses({ deepStudy = false, mindAndBody = false, emotionalIntelligence = false }) {
  /** @type {string[]} */
  const groups = [];
  if (mindAndBody) groups.push(SKILL_GROUP_BY_TALENT.mindAndBody);
  if (emotionalIntelligence) groups.push(SKILL_GROUP_BY_TALENT.emotionalIntelligence);
  return { skills: (deepStudy ? 2 : 0) + (mindAndBody ? 1 : 0) + (emotionalIntelligence ? 1 : 0), expertises: deepStudy ? 1 : 0, groups };
}

/**
 * The changes that bring what the module already applied to Erudition in line with what the actor's talents ask for.
 * Applying only the difference makes the sync safe to run again and again.
 * @param {{ skills: number, expertises: number, groups: string[] }} desired
 * @param {{ skills?: number, expertises?: number, groups?: string[] } | null | undefined} applied What the last sync recorded.
 */
export function planEruditionSync(desired, applied) {
  const before = { skills: Math.trunc(Number(applied?.skills ?? 0)) || 0, expertises: Math.trunc(Number(applied?.expertises ?? 0)) || 0, groups: Array.isArray(applied?.groups) ? applied.groups : [] };
  return {
    skills: desired.skills - before.skills,
    expertises: desired.expertises - before.expertises,
    addGroups: desired.groups.filter((group) => !before.groups.includes(group)),
    removeGroups: before.groups.filter((group) => !desired.groups.includes(group)),
  };
}

/** Does a sync plan change anything? @param {ReturnType<typeof planEruditionSync>} plan */
export const planChangesAnything = (plan) => plan.skills !== 0 || plan.expertises !== 0 || plan.addGroups.length > 0 || plan.removeGroups.length > 0;

/** How many Erudition picks Deep Contemplation lets a character reassign at once. */
export const DEEP_CONTEMPLATION_LIMIT = 2;

/** @param {{ type?: string, id?: string }} expertise */
const expertiseKey = (expertise) => `${expertise?.type ?? ''}:${expertise?.id ?? ''}`;

/**
 * How many picks differ between two states of Erudition: swapping one skill counts once, and so does swapping one expertise.
 * @param {{ skills?: string[], expertises?: Array<{ type?: string, id?: string }> }} before
 * @param {{ skills?: string[], expertises?: Array<{ type?: string, id?: string }> }} after
 */
export function changedPicks(before, after) {
  const skillsBefore = new Set(before?.skills ?? []);
  const skillsAfter = new Set(after?.skills ?? []);
  const expertisesBefore = new Set((before?.expertises ?? []).map(expertiseKey));
  const expertisesAfter = new Set((after?.expertises ?? []).map(expertiseKey));
  const gone = (/** @type {Set<string>} */ a, /** @type {Set<string>} */ b) => [...a].filter((key) => !b.has(key)).length;
  return Math.max(gone(skillsBefore, skillsAfter), gone(skillsAfter, skillsBefore)) + Math.max(gone(expertisesBefore, expertisesAfter), gone(expertisesAfter, expertisesBefore));
}

/**
 * Is the skill one of the actor's Erudition picks? A test with no known skill counts, so the player can decide.
 * @param {string | null | undefined} skillId
 * @param {string[] | null | undefined} picks
 */
export const isEruditionSkill = (skillId, picks) => !skillId || (picks ?? []).includes(skillId);

/* --- Strategist --- */

/** Marker kind an enemy holds for the Scholar whose Keen Insight weighs on it (disadvantage on its next test). */
export const KEEN_BY = 'keen-insight';

/** Focus Strategize's extra, Contingency, Overwhelm With Detail and Turning Point cost. */
export const FOCUS = Object.freeze({ strategizeExtra: 2, contingency: 2, overwhelm: 2, turningPoint: 2, fieldMedicine: 1, resuscitation: 3, anatomicalInsight: 1 });

/** How far Contingency reaches, in feet. */
export const CONTINGENCY_RANGE = 20;

/** The plot die face Contingency leaves in place of a complication (a blank one). */
export const CONTINGENCY_FACE = 4;

/** `uses` key of the once-per-scene Turning Point. */
export const TURNING_POINT_USE = 'turning-point';

/**
 * Did the character take a slow turn this round? A slow turn that is running or over counts.
 * @param {{ turnSpeed?: string | null, position?: 'before' | 'during' | 'after' }} turn
 */
export const tookSlowTurn = ({ turnSpeed, position }) => turnSpeed === 'slow' && position !== 'before';

/** Is this the item of Turning Point? @param {{ system?: { id?: string } } | null | undefined} item */
export const isTurningPoint = (item) => item?.system?.id === 'turning-point';

/* --- Artifabrian --- */

/** Attributes whose tests Overwhelm With Detail may use Lore for: cognitive and spiritual ones. */
const MIND_ATTRIBUTES = ['int', 'wil', 'awa', 'pre'];

/**
 * Is this a test Overwhelm With Detail may swap? Cognitive or spiritual, not a Lore test and not an attack.
 * @param {{ attributeId?: string | null, skillId?: string | null, isAttack?: boolean }} test
 */
export const isOverwhelmTest = ({ attributeId, skillId, isAttack }) => !isAttack && !!attributeId && MIND_ATTRIBUTES.includes(attributeId) && skillId !== 'lor';

/**
 * What the swap adds to the total: how much better the Lore modifier is than the skill modifier (0 when it is not).
 * @param {{ loreMod: number, skillMod: number }} mods
 */
export const overwhelmBonus = ({ loreMod, skillMod }) => Math.max(0, Math.trunc(Number(loreMod) || 0) - Math.trunc(Number(skillMod) || 0));

/* --- Surgeon --- */

/** The DC of a Field Medicine test. */
export const FIELD_MEDICINE_DC = 15;

/** DC of Field Medicine: 15, and with Resuscitation 5 more for every injury past the first. @param {{ resuscitation?: boolean, injuries?: number }} input */
export function fieldMedicineDc({ resuscitation = false, injuries = 0 }) {
  return FIELD_MEDICINE_DC + (resuscitation ? 5 * Math.max(0, Math.trunc(injuries) - 1) : 0);
}

/**
 * Health Field Medicine restores: the recovery die, plus Medicine ranks on a success, plus whatever the healing talents add.
 * @param {{ die: number, ranks: number, extra: number, success: boolean }} input
 */
export function fieldMedicineHeal({ die, ranks, extra, success }) {
  const base = Math.max(0, Math.trunc(Number(die) || 0));
  return base + (success ? Math.max(0, Math.trunc(ranks) || 0) : 0) + Math.max(0, Math.trunc(extra) || 0);
}

/**
 * Health the healing talents add to one act of healing.
 * @param {{ appliedMedicine: boolean, swiftHealer: boolean, loreRanks: number, medicineRanks: number }} input
 */
export function healingExtra({ appliedMedicine, swiftHealer, loreRanks, medicineRanks }) {
  return (appliedMedicine ? Math.max(0, Math.trunc(loreRanks) || 0) : 0) + (swiftHealer ? Math.max(0, Math.trunc(medicineRanks) || 0) : 0);
}

/** Does a damage card hold a healing roll? @param {Array<{ damageType?: string }> | null | undefined} rolls */
export const isHealingCard = (rolls) => Array.from(rolls ?? []).some((roll) => roll?.damageType === 'healing');

/**
 * Is this item a Regrowth heal (the Progression surge)? The infusion module covers those, so the healing riders step aside.
 * @param {{ id?: string, power?: string } | null | undefined} item
 */
export const isRegrowthItem = (item) => !!item && (/regrowth/i.test(String(item.id ?? '')) || item.power === 'prg');

/** The Exhausted penalty of Anatomical Insight: half the Medicine ranks, rounded up. @param {number} medicineRanks */
export const exhaustedPenalty = (medicineRanks) => Math.ceil(Math.max(0, Math.trunc(medicineRanks) || 0) / 2);

/** Creature sizes from smallest to largest. */
const SIZES = ['small', 'medium', 'large', 'huge', 'gargantuan'];

/**
 * Is the target the attacker's size or smaller? An unknown size is allowed, so the player decides.
 * @param {string | null | undefined} attackerSize @param {string | null | undefined} targetSize
 */
export function targetNotLarger(attackerSize, targetSize) {
  const a = SIZES.indexOf(String(attackerSize));
  const b = SIZES.indexOf(String(targetSize));
  return a < 0 || b < 0 || b <= a;
}
