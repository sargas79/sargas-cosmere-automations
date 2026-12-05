// @ts-check
/**
 * Changing what using an item costs. Pure: works on the entries of the system's consume dialog
 * (`{ type, resource, value: { min, max, actual } }`; `max` of -1 means no upper limit).
 */

/**
 * New cost values after adding `delta` (negative to reduce), never below 0. A fixed cost (`min` equals `max`) moves as
 * a whole; a variable cost keeps its cap and only its minimum moves. `actual` is reset to the new minimum, as the
 * dialog does when it opens. A cost already under `floor` is left as it is (Expansive Transmuter never takes a cost below 1).
 * @param {{ min: number, max: number, actual: number }} value
 * @param {number} delta
 * @param {number} [floor]
 * @returns {{ min: number, max: number, actual: number }}
 */
export function adjustCost(value, delta, floor = 0) {
  const min = Math.max(0, delta < 0 ? Math.max(value.min + delta, Math.min(value.min, floor)) : value.min + delta);
  const fixed = value.max === value.min;
  const max = fixed ? min : value.max;
  return { min, max, actual: min };
}

/**
 * @typedef {{ resource: string, delta: number, label?: string, floor?: number, set?: number }} CostMod
 * `set` makes the cost exactly that amount (a fixed cost) instead of moving it by `delta`.
 */

/**
 * Applies cost changes to the dialog entries in place. Only entries that spend the named actor resource and cost
 * something are touched.
 * @param {Array<{ type?: string, resource?: string, value: { min: number, max: number, actual: number } }>} entries
 * @param {CostMod[]} mods
 * @returns {boolean} Whether anything changed.
 */
export function applyCostMods(entries, mods) {
  let changed = false;
  for (const entry of entries) {
    if (entry.type !== 'resource') continue;
    for (const mod of mods) {
      if (mod.resource === entry.resource && Number.isFinite(mod.set)) {
        const set = Math.max(0, Math.trunc(/** @type {number} */ (mod.set)));
        if (entry.value.min !== set || entry.value.max !== set) changed = true;
        entry.value.min = set;
        entry.value.max = set;
        entry.value.actual = set;
        continue;
      }
      if (mod.resource !== entry.resource || !Number.isFinite(mod.delta) || mod.delta === 0) continue;
      if (entry.value.min <= 0 && entry.value.max <= 0) continue;
      const next = adjustCost(entry.value, mod.delta, mod.floor ?? 0);
      if (next.min !== entry.value.min || next.max !== entry.value.max) changed = true;
      entry.value.min = next.min;
      entry.value.max = next.max;
      entry.value.actual = next.actual;
    }
  }
  return changed;
}
