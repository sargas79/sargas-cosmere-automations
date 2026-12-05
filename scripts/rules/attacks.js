// @ts-check
/**
 * Which attacks count as weapon or unarmed attacks, as a pure function shared by the talents that care (Mighty, and later
 * milestones). No Foundry globals: the caller passes plain facts about the card's item.
 *
 * In cosmere-rpg 3.1.2 a weapon Strike's card item is an ephemeral action whose parent is the weapon (`isStrikeAction`), not
 * the weapon itself, so the item type alone is not enough.
 */

/** Unarmed attack actions: the basic one and the Agent talents that make an unarmed attack. */
export const UNARMED_ATTACK_IDS = Object.freeze(['unarmed-attack', 'unarmed_attack', 'cheap-shot', 'subtle-takedown']);

/** Talent actions that are weapon (or unarmed) attacks, by `system.id`. */
export const WEAPON_ATTACK_TALENT_IDS = Object.freeze([
  'feinting-strike',
  'wits-end',
  'devastating-blow',
  'fatal-thrust',
  'tagging-shot',
  'startling-blow',
  'meteoric-leap',
  'swift-strikes',
]);

/**
 * @typedef {Object} AttackItemFacts
 * @property {string} [type] The item type (`weapon`, `action`...).
 * @property {boolean} [isStrikeAction] The system's flag for a weapon Strike action.
 * @property {string} [parentType] The type of the item that owns this one (a weapon for a Strike action).
 * @property {string} [parentId] The `system.id` of the item that owns this one (`unarmed` for the Unarmed weapon).
 * @property {string} [id] The item's `system.id`.
 */

/** @param {AttackItemFacts | null | undefined} item */
export function isWeaponOrUnarmedAttack(item) {
  if (!item) return false;
  if (item.type === 'weapon' || item.isStrikeAction === true || item.parentType === 'weapon') return true;
  return !!item.id && (UNARMED_ATTACK_IDS.includes(item.id) || WEAPON_ATTACK_TALENT_IDS.includes(item.id));
}

/**
 * Is this an unarmed attack: the Unarmed Strike, an Agent talent that makes one, or a Strike with the Unarmed weapon?
 * @param {AttackItemFacts | null | undefined} item
 */
export function isUnarmedAttack(item) {
  if (!item) return false;
  return (!!item.id && UNARMED_ATTACK_IDS.includes(item.id)) || item.parentId === 'unarmed' || (item.type === 'weapon' && item.id === 'unarmed');
}

/**
 * The facts the check needs, read from a real item.
 * @param {any} item
 * @returns {AttackItemFacts | null}
 */
export function attackFacts(item) {
  if (!item) return null;
  return { type: item.type, isStrikeAction: item.isStrikeAction === true, parentType: item.parent?.type, parentId: item.parent?.system?.id, id: item.system?.id };
}
