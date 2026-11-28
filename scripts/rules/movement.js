// @ts-check
/**
 * Movement rate changes for conditions (Handbook pp. 294-295), as effect changes. Pure.
 *
 * Why overrides and priorities: effects run before the system computes the walking rate, so a formula cannot read it
 * (docs/spike-findings.md, section 3). Zero is an override. Half is an override of a number the module computes from the
 * actor's current base rate, refreshed by core/status-sync.js whenever Speed or effects change. When both apply, zero
 * has the higher priority and wins. Removing a condition removes its effect and the sheet value returns by itself.
 */
import { PATHS } from './paths.js';
import { CHANGE_MODES, add, change } from './effect-changes.js';

export const MOVEMENT_TYPES = Object.freeze(['walk', 'swim', 'fly']);

/** Change priorities: higher is applied later and wins an override. */
export const PRIORITY = Object.freeze({ halve: 60, zero: 100 });

/**
 * Half of a rate, rounded up.
 * @param {number} rate
 */
export const halveRate = (rate) => Math.ceil(Math.max(0, rate) / 2);

/**
 * @param {string} type
 * @param {number} value
 * @param {number} priority
 */
function overrideChanges(type, value, priority) {
  return [
    change(PATHS.movementRateUseOverride(type), CHANGE_MODES.OVERRIDE, 'true', priority),
    change(PATHS.movementRateOverride(type), CHANGE_MODES.OVERRIDE, Math.max(0, Math.trunc(value)), priority),
  ];
}

/** Movement rate 0 for every movement type. */
export function zeroMovementChanges() {
  return MOVEMENT_TYPES.flatMap((type) => overrideChanges(type, 0, PRIORITY.zero));
}

/**
 * Halved movement for every type that currently has a rate.
 * @param {Partial<Record<string, number>>} rates The base rate per movement type, in feet.
 */
export function halveMovementChanges(rates) {
  return MOVEMENT_TYPES.flatMap((type) => {
    const rate = rates[type] ?? 0;
    return rate > 0 ? overrideChanges(type, halveRate(rate), PRIORITY.halve) : [];
  });
}

/**
 * The penalty after standing up: 5 feet off the walking rate (never more than the rate itself).
 * @param {number} walkRate
 */
export function standUpChanges(walkRate) {
  return [add(PATHS.movementRateBonus('walk'), -Math.min(5, Math.max(0, walkRate)))];
}

/**
 * The base rates to halve, read from an actor's data. The walking rate is the system's derived value (it already
 * includes Speed bonuses and is not affected by this module's override). Swim and fly come from the stored data, so a
 * rate this module has itself halved is never halved again.
 * @param {any} actor
 * @returns {Record<string, number>}
 */
export function baseRates(actor) {
  /** @type {Record<string, number>} */
  const rates = {};
  const walk = actor?.system?.movement?.walk?.rate;
  rates.walk = Number(walk?.derived ?? walk?.base ?? 0) || 0;
  for (const type of ['swim', 'fly']) {
    const source = actor?._source?.system?.movement?.[type]?.rate;
    rates[type] = Number(source?.override ?? 0) || 0;
  }
  return rates;
}
