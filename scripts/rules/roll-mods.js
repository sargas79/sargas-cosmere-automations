// @ts-check
/**
 * Pure maths for roll modifiers: combining what several features want to do to one test. No Foundry globals.
 *
 * A feature's `rollMods(ctx)` (and `targetRollMods(ctx)` for the target of a test; check `ctx.isAttack` to limit it to attacks) returns one modifier or a list:
 *
 *   { advantage: true }            one source of advantage
 *   { disadvantage: true }         one source of disadvantage
 *   { bonus: 2 }                   flat bonus (negative for a penalty)
 *   { opportunity: 2 }             widen the Opportunity range by 2 (Opportunity on 18 and up instead of 20)
 *   { label: 'text' }              optional label for the roll note; defaults to the feature's name
 *   { optional: { id, label } }    the player may switch this modifier off for one test in the roll dialog
 *                                  (advantage and disadvantage only; flat bonuses are already on the roll)
 *   { optional: { id, label, defaultOff: true } }  the other way round: the modifier only applies once the player switches it on in the dialog
 *
 * Advantage and disadvantage cancel one for one: the net count decides, and it never stacks beyond a single
 * extra d20, exactly as the system's own roll dialog works.
 */

/** @typedef {'advantage' | 'disadvantage' | 'none'} AdvantageMode */

/**
 * @typedef {Object} RollModifier
 * @property {boolean | number} [advantage] `true` or a count of advantage sources.
 * @property {boolean | number} [disadvantage]
 * @property {number} [bonus]
 * @property {number} [opportunity] How many points to widen the Opportunity range by.
 * @property {string} [label]
 * @property {{ id: string, label: string, defaultOff?: boolean }} [optional]
 *
 * @typedef {Object} ModEntry One feature's modifier, as collected by the registry.
 * @property {string} featureId
 * @property {string} featureLabel
 * @property {RollModifier} modifier
 *
 * @typedef {{ type: 'advantage' | 'disadvantage' | 'bonus' | 'opportunity', value: number }} Effect
 * @typedef {{ featureId: string, label: string, effects: Effect[] }} Note
 *
 * @typedef {Object} Combined
 * @property {AdvantageMode} advantageMode The mode the roll should end up with.
 * @property {number} bonus Total flat bonus from the modifiers.
 * @property {number} opportunityWiden Total widening of the Opportunity range.
 * @property {number | undefined} opportunity The new Opportunity threshold, when widened.
 * @property {Note[]} notes What each feature did, for the roll note.
 * @property {boolean} changed Whether anything about the roll differs from before.
 * @property {Array<{ id: string, label: string, featureId: string, defaultOff?: boolean }>} toggles Modifiers the player may switch in the dialog (off by default when `defaultOff`).
 */

/** The d20 result at or above which an Opportunity happens unless something changes it. */
export const DEFAULT_OPPORTUNITY = 20;
/** The widest the range may get: a natural 1 is never an Opportunity. */
export const LOWEST_OPPORTUNITY = 2;

/**
 * @param {unknown} value `true`, a count, or nothing
 * @returns {number} A whole number of sources, 0 or more.
 */
function count(value) {
  if (value === true) return 1;
  if (typeof value === 'number' && Number.isFinite(value)) return Math.max(0, Math.floor(value));
  return 0;
}

/**
 * Cleans one modifier into numbers. Unknown keys are dropped.
 * @param {unknown} raw
 * @returns {{ advantage: number, disadvantage: number, bonus: number, opportunity: number, label?: string, optional?: { id: string, label: string, defaultOff?: boolean } }}
 */
export function normalizeModifier(raw) {
  const m = /** @type {Record<string, unknown>} */ (raw && typeof raw === 'object' ? raw : {});
  const bonus = typeof m.bonus === 'number' && Number.isFinite(m.bonus) ? Math.trunc(m.bonus) : 0;
  const widen = typeof m.opportunity === 'number' && Number.isFinite(m.opportunity) ? Math.max(0, Math.trunc(m.opportunity)) : 0;
  const out = { advantage: count(m.advantage), disadvantage: count(m.disadvantage), bonus, opportunity: widen };
  const optional = m.optional && typeof m.optional === 'object' ? /** @type {any} */ (m.optional) : null;
  const withLabel = typeof m.label === 'string' && m.label ? { ...out, label: m.label } : out;
  return optional && typeof optional.id === 'string' ? { ...withLabel, optional: { id: optional.id, label: String(optional.label ?? optional.id), ...(optional.defaultOff === true ? { defaultOff: true } : {}) } } : withLabel;
}

/**
 * Score of a mode: +1 advantage, -1 disadvantage, 0 none.
 * @param {AdvantageMode | string | undefined} mode
 */
function modeScore(mode) {
  if (mode === 'advantage') return 1;
  if (mode === 'disadvantage') return -1;
  return 0;
}

/**
 * The advantage mode left after sources cancel one for one.
 * @param {number} advantageSources
 * @param {number} disadvantageSources
 * @returns {AdvantageMode}
 */
export function netAdvantage(advantageSources, disadvantageSources) {
  const net = advantageSources - disadvantageSources;
  if (net > 0) return 'advantage';
  if (net < 0) return 'disadvantage';
  return 'none';
}

/**
 * Combines the modifiers with the roll's current state.
 * @param {ModEntry[]} entries
 * @param {{ advantageMode?: AdvantageMode | string, opportunity?: number }} [base] The roll's mode (for example from a
 *   fast-forward key) and Opportunity threshold before any modifier. A held advantage key counts as one source.
 * @param {{ disabled?: Iterable<string>, enabled?: Iterable<string> }} [options] Ids of optional modifiers the player switched off, and of the `defaultOff` ones they switched on.
 * @returns {Combined}
 */
export function combineModifiers(entries, base = {}, options = {}) {
  const disabled = new Set(options.disabled ?? []);
  const enabled = new Set(options.enabled ?? []);
  /** @type {Combined['toggles']} */
  const toggles = [];
  let advantage = Math.max(0, modeScore(base.advantageMode));
  let disadvantage = Math.max(0, -modeScore(base.advantageMode));
  let bonus = 0;
  let widen = 0;
  /** @type {Note[]} */
  const notes = [];

  for (const entry of entries) {
    const m = normalizeModifier(entry.modifier);
    if (m.optional) {
      toggles.push({ id: m.optional.id, label: m.optional.label, featureId: entry.featureId, ...(m.optional.defaultOff ? { defaultOff: true } : {}) });
      if (m.optional.defaultOff ? !enabled.has(m.optional.id) : disabled.has(m.optional.id)) continue;
    }
    advantage += m.advantage;
    disadvantage += m.disadvantage;
    bonus += m.bonus;
    widen += m.opportunity;

    /** @type {Effect[]} */
    const effects = [];
    if (m.advantage) effects.push({ type: 'advantage', value: m.advantage });
    if (m.disadvantage) effects.push({ type: 'disadvantage', value: m.disadvantage });
    if (m.bonus) effects.push({ type: 'bonus', value: m.bonus });
    if (m.opportunity) effects.push({ type: 'opportunity', value: m.opportunity });
    if (effects.length) notes.push({ featureId: entry.featureId, label: m.label ?? entry.featureLabel, effects });
  }

  const advantageMode = netAdvantage(advantage, disadvantage);
  const startingThreshold = base.opportunity ?? DEFAULT_OPPORTUNITY;
  const opportunity = widen > 0 ? Math.max(LOWEST_OPPORTUNITY, startingThreshold - widen) : undefined;
  const startingMode = netAdvantage(Math.max(0, modeScore(base.advantageMode)), Math.max(0, -modeScore(base.advantageMode)));

  return {
    advantageMode,
    bonus,
    opportunityWiden: widen,
    opportunity,
    notes,
    toggles,
    changed: advantageMode !== startingMode || bonus !== 0 || (opportunity !== undefined && opportunity !== startingThreshold),
  };
}

/**
 * A formula part for a flat bonus: `3`, or `-2` for a penalty.
 * @param {number} bonus
 */
export function bonusPart(bonus) {
  return String(bonus);
}
