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
