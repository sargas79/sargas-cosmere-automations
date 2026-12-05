// @ts-check
/**
 * Deciding what an attack did to each target, as pure functions. No Foundry globals.
 *
 * The system's attack card stores the targets with their defenses (`flags.cosmere-rpg.message.targets`, each
 * `{ uuid, name, def: { phy, cog, spi } }`) and shows a hit when the d20 total reaches the defense. It never records
 * the result and has no notion of "which defense": it shows all three. A graze is chosen on the damage card, which
 * keeps the choice in a field of the message object and applies graze damage without telling anyone.
 *
 * So an attack is resolved in two steps (core/attack-outcome.js does the Foundry side):
 * 1. When the card appears: `hit` or `miss` per target, from the total and the defense of the attack's type.
 * 2. When damage is applied with the graze switch on: `graze` for the targets it was applied to.
 */

/** @typedef {'hit' | 'miss' | 'graze'} Outcome */
/** @typedef {'phy' | 'cog' | 'spi'} DefenseType */

const DEFENSE_TYPES = ['phy', 'cog', 'spi'];

/**
 * Hit or miss: a total that reaches the defense hits.
 * @param {number} total
 * @param {number} defense
 * @returns {'hit' | 'miss'}
 */
export function hitOrMiss(total, defense) {
  return Number.isFinite(total) && Number.isFinite(defense) && total >= defense ? 'hit' : 'miss';
}

/**
 * Talents whose action tests a defense other than Physical, by `system.id`. The system has no field for the defense a test
 * is against (its cards show all three), so the talents that aim at Cognitive or Spiritual are listed here.
 * @type {Readonly<Record<string, DefenseType>>}
 */
export const TALENT_DEFENSES = Object.freeze({
  'cheap-shot': 'cog',
  'close-the-case': 'cog',
  'division': 'spi',
  'disorienting-flash': 'cog',
  'division-attack': 'spi',
  'fatal-thrust': 'cog',
  'feinting-strike': 'cog',
  'get-em-talking': 'spi',
  'living-soulcasting': 'spi',
  'painful-truth': 'spi',
  'sharp-eye': 'cog',
  'sinkhole': 'cog',
  'startling-blow': 'cog',
  'steadfast-challenge': 'spi',
  'synchronized-assault': 'cog',
  'tactical-ploy': 'cog',
  'turning-point': 'cog',
  'subtle-takedown': 'cog',
  'valiant-intervention': 'spi',
  'wits-end': 'cog',
});

/** The defense group an attribute belongs to: its tests are physical, cognitive or spiritual. @type {Readonly<Record<string, DefenseType>>} */
export const ATTRIBUTE_GROUPS = Object.freeze({ str: 'phy', spd: 'phy', int: 'cog', wil: 'cog', awa: 'spi', pre: 'spi' });

/**
 * Which defense an attack tests against. An explicit override a GM or another feature may put on the item
 * (`flags.sargas-cosmere-automations.defense`: `phy`, `cog` or `spi`) wins, then the talent list above, and otherwise
 * Physical is assumed, which is what weapon attacks use.
 * @param {unknown} override
 * @param {string | null | undefined} [itemId] The item's `system.id`.
 * @returns {DefenseType}
 */
export function defenseTypeFor(override, itemId) {
  if (typeof override === 'string' && DEFENSE_TYPES.includes(override)) return /** @type {DefenseType} */ (override);
  return (itemId && TALENT_DEFENSES[itemId]) || 'phy';
}

/**
 * Which defense a plain test (not an attack) is measured against when it has targets: the override or talent list, else
 * the group of the test's attribute (an Intellect test is against Cognitive defense), else Physical.
 * @param {unknown} override
 * @param {string | null | undefined} itemId
 * @param {string | null | undefined} attributeId
 * @returns {DefenseType}
 */
export function defenseForTest(override, itemId, attributeId) {
  if (typeof override === 'string' && DEFENSE_TYPES.includes(override)) return /** @type {DefenseType} */ (override);
  return (itemId && TALENT_DEFENSES[itemId]) || (attributeId && ATTRIBUTE_GROUPS[attributeId]) || 'phy';
}

/** Is this item one a talent list entry makes count as an attack-like test even without damage? @param {string | null | undefined} itemId */
export const isListedTestItem = (itemId) => !!itemId && Object.hasOwn(TALENT_DEFENSES, itemId);

/**
 * Is this chat message a d20 test with targets, attack or not? (Action or skill card, a total and at least one target.)
 * @param {{ type?: string | null, d20Total: number | null, targets: unknown[] }} facts
 */
export function isTestMessage({ type, d20Total, targets }) {
  return (type === 'action' || type === 'skill') && d20Total !== null && Number.isFinite(d20Total) && Array.isArray(targets) && targets.length > 0;
}

/**
 * The final word on one target: graze when the damage was applied as a graze, otherwise the roll result.
 * @param {'hit' | 'miss'} base
 * @param {boolean} grazed
 * @returns {Outcome}
 */
export function finalOutcome(base, grazed) {
  return grazed ? 'graze' : base;
}

/**
 * @typedef {{ uuid: string, name?: string, def?: Partial<Record<DefenseType, number>> }} TargetDescriptor
 * @typedef {{ type?: string | null, d20Total: number | null, damageRolls: number, targets: TargetDescriptor[], hasAttackItem?: boolean }} MessageFacts
 */

/**
 * Is this chat message an attack worth resolving? It must be an action card with a d20 test, at least one target, and
 * either damage or an item known to be an attack (a Recover or Aid card has no attack).
 * @param {MessageFacts} facts
 */
export function isAttackMessage({ type, d20Total, damageRolls, targets, hasAttackItem }) {
  if (type !== 'action' || d20Total === null || !Number.isFinite(d20Total)) return false;
  if (!Array.isArray(targets) || targets.length === 0) return false;
  return damageRolls > 0 || !!hasAttackItem;
}

/**
 * The hit or miss of every target of an attack card.
 * @param {{ total: number, targets: TargetDescriptor[], defenseType: DefenseType }} input
 * @returns {Array<{ uuid: string, name: string, outcome: 'hit' | 'miss' }>}
 */
export function resolveTargets({ total, targets, defenseType }) {
  return targets
    .filter((target) => target && typeof target.uuid === 'string')
    .map((target) => ({ uuid: target.uuid, name: target.name ?? '', outcome: hitOrMiss(total, target.def?.[defenseType] ?? 10) }));
}

/**
 * Which targets of an attack card a graze click applied to: those that are among the tokens the click acts on. The
 * system applies damage to the selected and/or targeted tokens, depending on its setting.
 * @param {TargetDescriptor[]} targets Targets stored on the card.
 * @param {Iterable<string>} appliedUuids Actor uuids of the tokens the damage goes to.
 * @returns {string[]} Uuids of the card targets that took the graze.
 */
export function grazedTargets(targets, appliedUuids) {
  const applied = new Set(appliedUuids);
  return targets.filter((target) => applied.has(target.uuid)).map((target) => target.uuid);
}

/**
 * Is a button press the application of damage (as opposed to reducing focus or healing by hand)?
 * @param {{ action?: string, multiplier?: string | number }} dataset The button's `data-` attributes.
 */
export function isDamageApplication({ action, multiplier }) {
  return action === 'apply-damage' && Number(multiplier) > 0;
}

/**
 * Remembers which (message, target, outcome) combinations were reported, so each is reported once.
 * @param {Set<string>} seen
 * @param {string} messageId
 * @param {string} targetUuid
 * @param {Outcome} outcome
 * @returns {boolean} True the first time.
 */
export function reportOnce(seen, messageId, targetUuid, outcome) {
  const key = `${messageId}|${targetUuid}|${outcome}`;
  if (seen.has(key)) return false;
  seen.add(key);
  if (seen.size > 1000) seen.delete(/** @type {string} */ (seen.values().next().value));
  return true;
}
