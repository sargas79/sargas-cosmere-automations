// @ts-check
/**
 * Adhesion facts as pure functions. No Foundry globals.
 *
 * sargas-cosmere-infusion puts a sub-effect flagged `{ infusionId, casterUuid, key }` on a character stuck by Living Adhesion; the
 * key of that effect is `restrained` and the infusion's surge is `adh`.
 */

/** The sub-effect key sargas-cosmere-infusion gives the Restrained effect of Living Adhesion. */
export const LIVING_ADHESION_KEY = 'restrained';

/**
 * Does the character carry a live Living Adhesion sub-effect of an Adhesion infusion?
 * @param {Iterable<any>} effects The actor's effects.
 * @param {string} moduleId The infusion module id (the scope of its flags).
 * @returns {boolean}
 */
export function carriesLivingAdhesion(effects, moduleId) {
  for (const effect of effects ?? []) {
    if (!effect || effect.disabled) continue;
    const sub = effect.flags?.[moduleId]?.sub;
    if (sub?.key === LIVING_ADHESION_KEY && sub.infusionId) return true;
  }
  return false;
}
