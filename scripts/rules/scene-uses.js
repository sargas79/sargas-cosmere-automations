// @ts-check
/**
 * Which uses an item gets back at the end of a scene, as pure functions. No Foundry globals.
 *
 * cosmere-rpg 3.1.x keeps item uses in `system.resources.<uses|charges|ammo>` as `{ value, max, recharge }`, and the
 * system never refills those whose `recharge` is `per_scene`. (Older item data kept the same fields in
 * `system.activation.uses`; that location is read too, so imported or unmigrated items still reset.)
 */

export const PER_SCENE = 'per_scene';

/**
 * Item data changes that refill every per-scene resource that is not already full.
 * @param {any} system An item's `system` data.
 * @returns {Record<string, number>} Update data keyed by path, empty when nothing needs refilling.
 */
export function perSceneRefill(system) {
  /** @type {Record<string, number>} */
  const changes = {};
  for (const [key, resource] of Object.entries(system?.resources ?? {})) {
    if (isEmptyable(resource)) changes[`system.resources.${key}.value`] = resource.max;
  }
  if (isEmptyable(system?.activation?.uses)) changes['system.activation.uses.value'] = system.activation.uses.max;
  return changes;
}

/**
 * @param {any} resource
 * @returns {resource is { value: number, max: number, recharge: string }}
 */
function isEmptyable(resource) {
  return !!resource && resource.recharge === PER_SCENE && Number.isFinite(resource.max) && Number.isFinite(resource.value) && resource.value < resource.max;
}
