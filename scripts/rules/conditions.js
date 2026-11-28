// @ts-check
/**
 * Condition basics shared by the condition features: which statuses are conditions, the bracket data some of them
 * carry, and reading the duration dialog. Pure: no Foundry globals.
 */

/** Statuses the module automates (Handbook pp. 293-295). */
export const CONDITIONS = Object.freeze([
  'afflicted', 'determined', 'disoriented', 'empowered', 'enhanced', 'exhausted', 'focused',
  'immobilized', 'prone', 'restrained', 'slowed', 'stunned', 'surprised', 'unconscious',
]);

/** Conditions whose every instance is its own module-managed effect carrying bracket data. */
export const INSTANCE_CONDITIONS = Object.freeze(['afflicted', 'enhanced']);

/** Attribute ids. */
export const ATTRIBUTES = Object.freeze(['str', 'spd', 'int', 'wil', 'awa', 'pre']);

/** Damage types an Afflicted instance may deal. */
export const AFFLICTED_TYPES = Object.freeze(['energy', 'impact', 'keen', 'spirit', 'vital']);

/** A dice formula the module is willing to roll: dice, numbers, + - * / and parentheses. @param {unknown} formula */
export function isSafeFormula(formula) {
  return typeof formula === 'string' && formula.trim().length > 0 && formula.length <= 60 && /^[0-9dD+\-*/() ]+$/.test(formula) && /\d/.test(formula);
}

/**
 * Cleans the bracket data of a condition. Returns an error key (under SARGAS_CA.Conditions.Errors) when it is unusable.
 * @param {string} status
 * @param {any} data
 * @returns {{ ok: true, data: Record<string, unknown> | null } | { ok: false, error: string }}
 */
export function normalizeConditionData(status, data) {
  if (status === 'afflicted') {
    const formula = typeof data?.formula === 'string' ? data.formula.trim() : '';
    if (!formula) return { ok: true, data: null };
    if (!isSafeFormula(formula)) return { ok: false, error: 'BadFormula' };
    const damageType = data?.damageType ?? 'vital';
    if (!AFFLICTED_TYPES.includes(damageType)) return { ok: false, error: 'BadDamageType' };
    return { ok: true, data: { formula, damageType } };
  }
  if (status === 'enhanced') {
    const bonus = Number(data?.bonus);
    if (!ATTRIBUTES.includes(data?.attribute) || !Number.isInteger(bonus) || bonus === 0) return { ok: false, error: 'BadEnhanced' };
    return { ok: true, data: { attribute: data.attribute, bonus } };
  }
  if (status === 'exhausted') {
    const penalty = Math.abs(Math.trunc(Number(data?.penalty ?? 1)));
    if (!Number.isFinite(penalty) || penalty < 1) return { ok: false, error: 'BadPenalty' };
    return { ok: true, data: { penalty } };
  }
  return { ok: true, data: null };
}

/**
 * Reads the duration dialog's form values into `applyCondition` options.
 * @param {string} status
 * @param {{ rounds?: string | number, untilEndOfNextTurn?: boolean, formula?: string, damageType?: string, attribute?: string, bonus?: string | number, penalty?: string | number }} form
 * @returns {{ ok: true, options: { rounds?: number, untilEndOfNextTurn?: boolean, data?: Record<string, unknown> } } | { ok: false, error: string }}
 */
export function parseConditionForm(status, form) {
  /** @type {{ rounds?: number, untilEndOfNextTurn?: boolean, data?: Record<string, unknown> }} */
  const options = {};
  const rounds = form.rounds === '' || form.rounds === undefined ? 0 : Number(form.rounds);
  if (!Number.isFinite(rounds) || rounds < 0) return { ok: false, error: 'BadRounds' };
  if (form.untilEndOfNextTurn) options.untilEndOfNextTurn = true;
  else if (rounds > 0) options.rounds = Math.floor(rounds);
  const checked = normalizeConditionData(status, form);
  if (!checked.ok) return checked;
  if (checked.data) options.data = checked.data;
  return { ok: true, options };
}
