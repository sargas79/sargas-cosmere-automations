// @ts-check
/**
 * Actor data paths that effects may target, as found in the cosmere-rpg 3.1.2 source (see docs/spike-findings.md).
 * Pure: no Foundry globals.
 *
 * Rules of thumb that the findings establish:
 * - Active effects are applied BEFORE the system's secondary derived data, so an effect on a derived value
 *   (`...derived`) is overwritten. Use the `bonus` field of a derived value (`defenses.phy.bonus`, `deflect.bonus`,
 *   `movement.walk.rate.bonus`, `resources.hea.max.bonus`, `skills.ath.mod.bonus`) or, to replace a value outright,
 *   its `override` together with `useOverride`.
 * - Attributes: `attributes.<id>.bonus` counts for tests, initiative, senses, movement (Speed), carrying (Strength)
 *   and the recovery die (Willpower). It does NOT count for defenses, maximum health or maximum focus, which read only
 *   `attributes.<id>.value`.
 */

/** @typedef {'str' | 'spd' | 'int' | 'wil' | 'awa' | 'pre'} Attribute */
/** @typedef {'phy' | 'cog' | 'spi'} DefenseGroup */
/** @typedef {'walk' | 'swim' | 'fly'} MovementType */
/** @typedef {'hea' | 'foc' | 'inv'} Resource */

export const PATHS = Object.freeze({
  /** Bonus to an attribute: tests, initiative, senses, movement, carrying, recovery die. Not defenses or max resources. */
  attributeBonus: (/** @type {string} */ attribute) => `system.attributes.${attribute}.bonus`,
  /** Bonus added to the final modifier of one skill (on top of rank and attribute). */
  skillModBonus: (/** @type {string} */ skill) => `system.skills.${skill}.mod.bonus`,
  /** Bonus to a defense: `phy`, `cog` or `spi`. */
  defenseBonus: (/** @type {string} */ group) => `system.defenses.${group}.bonus`,
  /** Bonus to Deflect. */
  deflectBonus: 'system.deflect.bonus',
  /** Bonus (or penalty, negative) to a movement rate in feet. */
  movementRateBonus: (/** @type {string} */ type = 'walk') => `system.movement.${type}.rate.bonus`,
  /** Replaces a movement rate: set `movementRateUseOverride` to true as well. */
  movementRateOverride: (/** @type {string} */ type = 'walk') => `system.movement.${type}.rate.override`,
  movementRateUseOverride: (/** @type {string} */ type = 'walk') => `system.movement.${type}.rate.useOverride`,
  /** Bonus to a maximum: health, focus or Investiture. The system raises the current value by the same amount when the maximum rises. */
  resourceMaxBonus: (/** @type {string} */ resource) => `system.resources.${resource}.max.bonus`,
  /** Current value of a resource (what a prompt or the relay may write). */
  resourceValue: (/** @type {string} */ resource) => `system.resources.${resource}.value`,
  /** Bonus to the senses range. */
  sensesRangeBonus: 'system.senses.range.bonus',
});

/**
 * The two changes that set a movement rate to a fixed number, for example 0 for "cannot move".
 * @param {number} rate
 * @param {string} [type]
 * @returns {Array<{ key: string, mode: number, value: string }>} Effect changes (mode 5 is OVERRIDE).
 */
export function fixedMovementChanges(rate, type = 'walk') {
  return [
    { key: PATHS.movementRateUseOverride(type), mode: 5, value: 'true' },
    { key: PATHS.movementRateOverride(type), mode: 5, value: String(Math.max(0, Math.trunc(rate))) },
  ];
}

/** Walking movement rates by Speed, from the system's table (`data/actor/common.ts`, `MOVEMENT_RATES`). */
export const WALK_RATES = Object.freeze([20, 25, 30, 40, 60, 80]);

/**
 * The walking rate the system derives for a Speed total (value plus bonus), for effects that need a computed rate.
 * Same step table as the system: one step per two points of Speed.
 * @param {number} speed
 */
export function walkRateForSpeed(speed) {
  const index = Math.min(Math.ceil(Math.max(0, speed) / 2), WALK_RATES.length - 1);
  return WALK_RATES[index];
}
