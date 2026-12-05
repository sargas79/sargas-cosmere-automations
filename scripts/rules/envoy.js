// @ts-check
/**
 * Rules of the Envoy path (Handbook pp. 83-89) as pure functions. No Foundry globals.
 */

/** The marker kind (core/markers.js) an Envoy holds for each enemy they pacified. */
export const PACIFIED = 'pacified';

/** The marker kind an enemy holds for the Envoy whose Steadfast Challenge it failed: it tests at a disadvantage against them. */
export const CHALLENGED_BY = 'challenged-by';

/** Skills Well Dressed looks at: Deception, Leadership and Persuasion. */
export const PRESENCE_SKILLS = Object.freeze(['dec', 'lea', 'prs']);

/** Defense bonus Stalwart Presence grants. */
export const STALWART_BONUS = 2;

/** Focus Calm Appeal and Stalwart Presence cost. */
export const FOCUS_COST = 1;

/** Conditions Devoted Presence can lift. */
export const DEVOTED_CONDITIONS = Object.freeze(['prone', 'slowed', 'stunned', 'surprised']);

/** The three defenses, for Stalwart Presence's choice. */
export const DEFENSE_GROUPS = Object.freeze(['phy', 'cog', 'spi']);

/**
 * Does an item (or its id) match one of the given ids?
 * @param {{ system?: { id?: string } } | null | undefined} item
 * @param {readonly string[]} ids
 */
export const hasItemId = (item, ids) => !!item?.system?.id && ids.includes(item.system.id);

/**
 * How many of the targeted characters a Rousing Presence or Steadfast Challenge reaches, and what the extra ones cost.
 * One target is free; each further one costs 1 focus, up to the number Practiced Oratory allows.
 * @param {{ requested: number, extraAllowed: number }} input
 * @returns {{ count: number, extra: number, ignored: number }} `count` targets used, `extra` of them paid for, `ignored` dropped.
 */
export function planTargets({ requested, extraAllowed }) {
  const asked = Math.max(0, Math.trunc(requested) || 0);
  if (asked === 0) return { count: 0, extra: 0, ignored: 0 };
  const extra = Math.min(asked - 1, Math.max(0, Math.trunc(extraAllowed) || 0));
  return { count: 1 + extra, extra, ignored: asked - 1 - extra };
}

/**
 * Does Well Dressed give advantage on this test? A Deception, Leadership or Persuasion test, dressed for it, the first one of the scene.
 * @param {{ skillId?: string | null, dressed: boolean, usesLeft: number }} test
 */
export const wellDressedApplies = ({ skillId, dressed, usesLeft }) => !!skillId && PRESENCE_SKILLS.includes(skillId) && dressed && usesLeft > 0;

/** Is this actor a minion? @param {{ system?: { role?: string } } | null | undefined} actor */
export const isMinion = (actor) => actor?.system?.role === 'minion';

/**
 * Peaceful Solution: are all non-minion enemies pacified (and is there at least one)?
 * @param {Array<{ uuid: string, minion: boolean }>} enemies
 * @param {Iterable<string>} pacified Uuids of the characters the Envoy pacified.
 */
export function allNonMinionsPacified(enemies, pacified) {
  const calm = new Set(pacified);
  const relevant = enemies.filter((enemy) => !enemy.minion);
  return relevant.length > 0 && relevant.every((enemy) => calm.has(enemy.uuid));
}

/**
 * The combat's enemies of a character: hostile tokens other than the character.
 * @param {string} actorUuid
 * @param {Array<{ uuid?: string, disposition?: number, minion: boolean }>} combatants
 * @returns {Array<{ uuid: string, minion: boolean }>}
 */
export function enemiesIn(actorUuid, combatants) {
  /** @type {Map<string, { uuid: string, minion: boolean }>} */
  const found = new Map();
  for (const c of combatants) {
    if (c.uuid && c.uuid !== actorUuid && c.disposition === -1) found.set(c.uuid, { uuid: c.uuid, minion: c.minion });
  }
  return [...found.values()];
}

/**
 * Did a roll's modifier notes (stored on the roll by core/roll-mods.js) come from this feature?
 * @param {unknown} notes
 * @param {string} featureId
 */
export const notesInclude = (notes, featureId) => Array.isArray(notes) && notes.some((note) => note?.featureId === featureId);

/**
 * Extra focus Applied Motivation adds to a recovery: half the Envoy's Lore ranks, rounded up.
 * @param {number} loreRanks
 */
export const appliedMotivationBonus = (loreRanks) => Math.ceil(Math.max(0, Math.trunc(loreRanks) || 0) / 2);

/**
 * The targets Devoted Presence has something to lift from, with the conditions each has.
 * @param {Array<{ uuid: string, statuses: Iterable<string> }>} targets
 * @returns {Array<{ uuid: string, conditions: string[] }>}
 */
export function devotedTargets(targets) {
  return targets
    .map((target) => ({ uuid: target.uuid, conditions: DEVOTED_CONDITIONS.filter((status) => new Set(target.statuses).has(status)) }))
    .filter((target) => target.conditions.length > 0);
}

/**
 * The allies Inspired Zeal may pick from: the Envoy's allies other than the one who used Determined.
 * @param {Array<{ uuid: string }>} allies
 * @param {string} userUuid The ally who used Determined.
 */
export const zealCandidates = (allies, userUuid) => allies.filter((ally) => ally.uuid !== userUuid);

/** `system.id` of the basic Gain Advantage action (the system writes it with an underscore). */
export const GAIN_ADVANTAGE_IDS = Object.freeze(['gain_advantage', 'gain-advantage']);

/** The marker kind an ally holds for a target they have an advantage against (Guiding Oration). */
export const GUIDED_ADVANTAGE = 'guided-advantage';

/** Feet from the target within which Guiding Oration's ally must stand. */
export const GUIDING_RANGE = 10;

/**
 * Health Rallying Shout restores to an Unconscious ally at 0 health: their recovery die plus the Envoy's Leadership ranks.
 * @param {number} recoveryRoll
 * @param {number} leadershipRanks
 */
export const rallyHeal = (recoveryRoll, leadershipRanks) => Math.max(0, Math.trunc(recoveryRoll) || 0) + Math.max(0, Math.trunc(leadershipRanks) || 0);
