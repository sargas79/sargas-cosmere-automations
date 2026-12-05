// @ts-check
/**
 * Features that make a character ignore a condition's effects (Workform and Exhausted, Relayform and Slowed). A feature declares
 * `ignoresConditions: (ctx) => string | string[]` (status ids); the condition features ask here before they do anything, so a condition
 * never has to know which feature lifts it. The status itself stays on the character; only what this module does for it is switched off.
 * Managed effects are brought in step again by core/status-sync.js whenever the feature's own conditions change (for example the active form).
 */
import { registry } from './registry.js';

/**
 * The status ids this actor currently ignores.
 * @param {any} actor
 * @returns {Set<string>}
 */
export function ignoredConditions(actor) {
  return new Set(registry.collect('ignoresConditions', actor).map(({ modifier }) => String(modifier)));
}

/**
 * Does this actor ignore the condition right now?
 * @param {any} actor
 * @param {string} status
 */
export const ignoresCondition = (actor, status) => ignoredConditions(actor).has(status);
