// @ts-check
/**
 * Afflicted instances: pure helpers. Each instance is its own effect carrying `{ formula, damageType }` in this
 * module's flag data (see core/conditions.js). No Foundry globals.
 */
import { managedMeta } from './effect-changes.js';

/**
 * @typedef {{ id: string, name: string, formula: string | null, damageType: string }} AfflictedInstance
 */

/**
 * One entry per Afflicted effect. An effect without a formula (the plain status from the HUD) has `formula: null`.
 * @param {Iterable<any>} effects
 * @returns {AfflictedInstance[]}
 */
export function afflictedInstances(effects) {
  return Array.from(effects).map((effect) => {
    const data = managedMeta(effect.flags)?.data;
    return { id: effect.id, name: effect.name ?? 'Afflicted', formula: typeof data?.formula === 'string' && data.formula ? data.formula : null, damageType: data?.damageType ?? 'vital' };
  });
}

/**
 * Health to give back when an applied Afflicted damage is undone.
 * @param {number} before
 * @param {number} after
 */
export function restoredHealth(before, after) {
  return Math.max(0, before - after);
}
