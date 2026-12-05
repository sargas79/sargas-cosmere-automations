// @ts-check
/**
 * Warrior talent rules as pure functions. No Foundry globals.
 */

/** The system's id of the Brace action. */
export const BRACE_ID = 'brace';

/**
 * Is this item the Brace action?
 * @param {{ system?: { id?: string } } | null | undefined} item
 */
export const isBraceAction = (item) => item?.system?.id === BRACE_ID;

/* --- Duelist --- */

/** Feinting Strike: the focus the action costs. */
export const FEINTING_STRIKE_COST = 2;

/** Wit's End: the focus the action costs. */
export const WITS_END_COST = 1;

/**
 * The focus a Feinting Strike drains from the target: the attacker's Intimidation ranks on a hit, half of that (rounded up)
 * on a graze, nothing on a miss.
 * @param {{ outcome: string, ranks: number }} input
 */
export function feintingFocusLoss({ outcome, ranks }) {
  const n = Math.max(0, Math.trunc(Number(ranks)) || 0);
  if (outcome === 'hit') return n;
  if (outcome === 'graze') return Math.ceil(n / 2);
  return 0;
}

/**
 * How far Signature Weapon widens the Opportunity range: 1, and 2 from tier 3.
 * @param {number} tier
 */
export const signatureOpportunity = (tier) => (Math.trunc(Number(tier)) >= 3 ? 2 : 1);

/**
 * The weapon type an item stands for: a weapon's own id, or the id of the weapon a Strike action belongs to. Pass the facts
 * from `attackFacts` (rules/attacks.js).
 * @param {{ type?: string, id?: string, parentType?: string, parentId?: string } | null | undefined} facts
 * @returns {string | null}
 */
export function weaponTypeOf(facts) {
  if (!facts) return null;
  if (facts.type === 'weapon') return facts.id ?? null;
  if (facts.parentType === 'weapon') return facts.parentId ?? null;
  return null;
}

/**
 * The weapon types a character may pick for Signature Weapon: the ones they hold an expertise in, else the weapons they own.
 * @param {Array<{ type?: string, id?: string, label?: string | null }>} expertises
 * @param {Array<{ id: string, name: string }>} weapons Owned weapons (`system.id` and name).
 * @param {(id: string) => string} [labelOf] Display name for an expertise id.
 * @returns {Array<{ value: string, label: string }>}
 */
export function weaponTypeOptions(expertises, weapons, labelOf = (id) => id) {
  /** @type {Map<string, string>} */
  const found = new Map();
  for (const e of expertises ?? []) {
    if (e?.type === 'weapon' && typeof e.id === 'string' && e.id) found.set(e.id, e.label || labelOf(e.id));
  }
  if (found.size === 0) for (const w of weapons ?? []) if (w?.id) found.set(w.id, w.name || w.id);
  return [...found].map(([value, label]) => ({ value, label }));
}

/**
 * The extra dice Wit's End adds: 4d6, then two more dice per tier from tier 3 (never past tier 5).
 * @param {number} tier
 */
export function witsEndDice(tier) {
  const t = Math.min(5, Math.max(1, Math.trunc(Number(tier)) || 1));
  return `${4 + Math.max(0, t - 2) * 2}d6`;
}

/**
 * Damage that skips deflect, worked out after the system applied it. The system's own number is the damage left once
 * deflect was taken off; the card total is what was rolled. Never goes below the system's number.
 * @param {{ calculated: number, deflect: number, cardTotal: number }} input
 */
export function damageIgnoringDeflect({ calculated, deflect, cardTotal }) {
  const taken = Number.isFinite(calculated) ? calculated : 0;
  const d = Math.max(0, Number(deflect) || 0);
  const total = Number.isFinite(cardTotal) ? cardTotal : taken;
  return Math.max(taken, Math.min(total, taken + d));
}

/* --- Shardbearer --- */

/** Shattering Blow: the focus it costs. */
export const SHATTERING_BLOW_COST = 2;

/**
 * Does the character wear Shardplate? Armor has no such field, so an equipped armor item named that way counts.
 * @param {Iterable<{ type?: string, name?: string, system?: { id?: string, equipped?: boolean } }>} items An actor's items.
 */
export function wearsShardplate(items) {
  for (const item of items ?? []) {
    if (item?.type !== 'armor' || item.system?.equipped !== true) continue;
    if (/shard\s*-?\s*plate/i.test(`${item.name ?? ''} ${item.system?.id ?? ''}`)) return true;
  }
  return false;
}

/**
 * The dice that double a damage roll: one entry per die size, with as many dice as the roll already had.
 * @param {Array<{ faces?: number, number?: number }>} terms The roll's terms (only dice terms count).
 * @returns {string[]} For example `['2d8', '1d6']`.
 */
export function doubleDiceSpecs(terms) {
  /** @type {Map<number, number>} */
  const counts = new Map();
  for (const term of terms ?? []) {
    const faces = Number(term?.faces);
    const number = Math.trunc(Number(term?.number));
    if (![4, 6, 8, 10, 12, 20].includes(faces) || !(number > 0)) continue;
    counts.set(faces, (counts.get(faces) ?? 0) + number);
  }
  return [...counts].map(([faces, number]) => `${Math.min(99, number)}d${faces}`);
}

/**
 * Is the target's Strength score lower than the attacker's (so Meteoric Leap knocks it Prone)?
 * @param {{ attacker: unknown, target: unknown }} scores
 */
export function isSmaller({ attacker, target }) {
  const a = Number(attacker);
  const b = Number(target);
  return Number.isFinite(a) && Number.isFinite(b) && b < a;
}

/**
 * Can the character use Shattering Blow with this attack: unarmed, a two-handed weapon, or a hand free?
 * @param {{ unarmed: boolean, twoHanded: boolean, handsInUse: number }} facts
 */
export const shatterQualifies = ({ unarmed, twoHanded, handsInUse }) => unarmed === true || twoHanded === true || Number(handsInUse) < 2;

/**
 * The hands an actor's held items use: two for a two-handed hold, one for any other.
 * @param {Iterable<{ system?: { equipped?: boolean, equip?: { type?: string, hold?: string | null } } }>} items
 */
export function handsInUse(items) {
  let hands = 0;
  for (const item of items ?? []) {
    if (item?.system?.equipped !== true || item.system.equip?.type !== 'hold') continue;
    hands += item.system.equip.hold === 'two_handed' ? 2 : 1;
  }
  return hands;
}

/**
 * The armor Shattering Blow takes a charge from: the first equipped armor that still has one.
 * @template {{ type?: string, system?: { equipped?: boolean, resources?: { charges?: { value?: number } } } }} I
 * @param {Iterable<I>} items
 * @returns {I | null}
 */
export function chargedArmor(items) {
  for (const item of items ?? []) {
    if (item?.type === 'armor' && item.system?.equipped === true && Number(item.system.resources?.charges?.value) > 0) return item;
  }
  return null;
}

/**
 * A charge count after a change, kept between 0 and the maximum.
 * @param {{ value: number, max?: number | null, delta: number }} input
 */
export function chargesAfter({ value, max, delta }) {
  const cap = typeof max === 'number' && Number.isFinite(max) ? max : Infinity;
  return Math.min(cap, Math.max(0, Math.trunc(Number(value) || 0) + Math.trunc(delta)));
}

/**
 * How far Shattering Blow pushes a target that lost health: 5 feet, and 5 more for each point of Strength above 5.
 * @param {number} strength
 */
export const pushDistance = (strength) => 5 + 5 * Math.max(0, Math.trunc(Number(strength) || 0) - 5);

/** The dice of fall damage for a push into a large object: 1d6 per 10 feet. @param {number} feet */
export const pushFallDice = (feet) => Math.floor(Math.max(0, feet) / 10);

/* --- Soldier --- */

/** Defensive Position: the disadvantages attacks against a Bracing character get. */
export const DEFENSIVE_POSITION_DISADVANTAGES = 2;

/** Formation Drills: how close the ally must be, in feet. */
export const FORMATION_RANGE = 10;

/**
 * The extra dice Devastating Blow adds: 2d8, then one more die per tier from tier 3 (never past tier 5).
 * @param {number} tier
 */
export function devastatingBlowDice(tier) {
  const t = Math.min(5, Math.max(1, Math.trunc(Number(tier)) || 1));
  return `${2 + Math.max(0, t - 2)}d8`;
}
