// @ts-check
/**
 * Reactions that answer an attack before it lands (Soulcast Defense, Realmic Evasion, Tension Parry later), as pure functions.
 * No Foundry globals. core/reaction-defense.js draws the card buttons and does the writing.
 *
 * The defender tests a skill against the attack's total; a pass turns the attack into a miss, a fail into a graze.
 */

/** @typedef {'melee' | 'ranged'} AttackKind */

/** Reach of a character without a longer weapon or talent, in feet. */
export const DEFAULT_REACH = 5;

/** Flag key (below the module scope) that remembers which reaction buttons were used on a card. */
export const USED_FLAG = 'reactionsUsed';

/** Flag key (below the module scope) holding the outcomes the reactions decided, by target. */
export const OUTCOME_FLAG = 'reactionOutcomes';

/**
 * Whether an attack item is melee or ranged: its own attack type, else that of the weapon a Strike belongs to.
 * @param {{ attackType?: string | null, parentAttackType?: string | null } | null | undefined} facts
 * @returns {AttackKind | null}
 */
export function attackKind(facts) {
  for (const value of [facts?.attackType, facts?.parentAttackType]) {
    if (value === 'melee' || value === 'ranged') return value;
  }
  return null;
}

/**
 * What the test decides: reaching the attack's total turns the hit into a miss, falling short into a graze.
 * @param {number} testTotal
 * @param {number} attackTotal
 * @returns {'miss' | 'graze'}
 */
export const reactionOutcome = (testTotal, attackTotal) => (Number(testTotal) >= Number(attackTotal) ? 'miss' : 'graze');

/**
 * The targets of an attack the defender may protect: themselves, and with `allies` the allies within `reach`. Only targets the attack
 * hit qualify (a miss needs no reaction), and one a reaction already decided is left out.
 * @param {Object} input
 * @param {string} input.defender Actor uuid of the character who would react.
 * @param {Array<{ uuid: string, outcome: 'hit' | 'miss' }>} input.targets The attack's targets with their result.
 * @param {boolean} input.allies Whether allies may be protected too.
 * @param {(uuid: string) => boolean} input.isAllyInReach Is this target an ally of the defender within reach?
 * @param {Record<string, unknown> | null | undefined} [input.decided] The outcomes already decided, by target uuid key.
 * @returns {string[]} Target uuids.
 */
export function protectable({ defender, targets, allies, isAllyInReach, decided }) {
  return targets
    .filter((target) => target.outcome === 'hit' && !isDecided(decided, target.uuid))
    .filter((target) => target.uuid === defender || (allies && isAllyInReach(target.uuid)))
    .map((target) => target.uuid);
}

/**
 * Flag keys allow letters, digits, dashes and underscores only.
 * @param {...string} parts
 */
export const flagKey = (...parts) => parts.map((part) => String(part).replace(/[^A-Za-z0-9_-]/g, '_')).join('-');

/** Was an outcome already decided for this target? @param {unknown} decided @param {string} targetUuid */
export const isDecided = (decided, targetUuid) => !!decided && typeof decided === 'object' && !!(/** @type {Record<string, unknown>} */ (decided)[flagKey(targetUuid)]);

/**
 * Was this button used already?
 * @param {unknown} used The card's stored map.
 * @param {string} key
 */
export const isUsed = (used, key) => !!used && typeof used === 'object' && /** @type {Record<string, unknown>} */ (used)[key] === true;

/**
 * @typedef {Object} TakenFacts One damage card of the system ("damage taken").
 * @property {string} id
 * @property {number} timestamp
 * @property {{ target?: string, health?: number, damageTaken?: number, undo?: boolean } | null | undefined} taken The system's flag on the card.
 */

/**
 * Damage cards that landed on a target after an attack card and can still be undone.
 * @param {TakenFacts[]} cards
 * @param {{ targetUuid: string, since: number }} when
 * @returns {TakenFacts[]}
 */
export function appliedDamageSince(cards, { targetUuid, since }) {
  return cards.filter((card) => card.taken?.target === targetUuid && card.taken.undo === true && Number(card.taken.damageTaken) > 0 && card.timestamp >= since);
}

/**
 * Health a damage card took off, the way the system's own Undo gives it back.
 * @param {{ health?: number, damageTaken?: number } | null | undefined} taken
 * @returns {number}
 */
export function damageToRestore(taken) {
  const health = Math.max(0, Number(taken?.health) || 0);
  const damage = Math.max(0, Number(taken?.damageTaken) || 0);
  return Math.min(health, damage);
}

/**
 * The health after giving back the damage of some cards.
 * @param {number} current
 * @param {TakenFacts[]} cards
 * @param {number | null} [max] The most health the character can have, when known.
 * @returns {{ restored: number, health: number }}
 */
export function healthAfterUndo(current, cards, max = null) {
  const restored = cards.reduce((sum, card) => sum + damageToRestore(card.taken), 0);
  const raw = Number(current) + restored;
  return { restored, health: max !== null && Number.isFinite(max) && max > 0 ? Math.min(max, raw) : raw };
}
