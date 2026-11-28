// @ts-check
/**
 * Pure helpers for automation modes (auto / prompt / off). No Foundry globals.
 *
 * The world setting stores only the modes the GM changed ("overrides"). A feature without an override runs in its
 * descriptor's `defaultMode`, so new features show up in the menu with sensible defaults and a later change of a
 * default reaches everyone who never touched that row.
 */

/** @typedef {'auto' | 'prompt' | 'off'} Mode */

const MODES = ['auto', 'prompt', 'off'];

/**
 * @param {unknown} value
 * @returns {value is Mode}
 */
export function isMode(value) {
  return typeof value === 'string' && MODES.includes(value);
}

/**
 * Drops anything that is not a `{ featureId: mode }` entry with a valid mode.
 * @param {unknown} raw
 * @returns {Record<string, Mode>}
 */
export function sanitizeOverrides(raw) {
  /** @type {Record<string, Mode>} */
  const out = {};
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return out;
  for (const [id, mode] of Object.entries(raw)) {
    if (isMode(mode)) out[id] = mode;
  }
  return out;
}

/**
 * The mode a feature runs in.
 * @param {Record<string, unknown> | null | undefined} overrides
 * @param {{ id: string, defaultMode: Mode }} feature
 * @returns {Mode}
 */
export function resolveMode(overrides, feature) {
  const stored = overrides?.[feature.id];
  return isMode(stored) ? stored : feature.defaultMode;
}

/**
 * Every feature mapped to its effective mode.
 * @param {Array<{ id: string, defaultMode: Mode }>} features
 * @param {Record<string, unknown> | null | undefined} overrides
 * @returns {Record<string, Mode>}
 */
export function fillModes(features, overrides) {
  /** @type {Record<string, Mode>} */
  const map = {};
  for (const feature of features) map[feature.id] = resolveMode(overrides, feature);
  return map;
}

/**
 * Reduces a full `{ id: mode }` map to the entries that differ from the defaults.
 * Unknown feature ids are kept so a feature that is temporarily not registered does not lose its setting.
 * @param {Record<string, unknown>} map
 * @param {Array<{ id: string, defaultMode: Mode }>} features
 * @returns {Record<string, Mode>}
 */
export function overridesFromMap(map, features) {
  const defaults = new Map(features.map((f) => [f.id, f.defaultMode]));
  /** @type {Record<string, Mode>} */
  const out = {};
  for (const [id, mode] of Object.entries(map ?? {})) {
    if (!isMode(mode)) continue;
    if (defaults.get(id) === mode) continue;
    out[id] = mode;
  }
  return out;
}

/**
 * Which features changed mode between two full maps.
 * @param {Record<string, Mode>} before
 * @param {Record<string, Mode>} after
 * @returns {Array<{ id: string, from: Mode | undefined, to: Mode }>}
 */
export function diffModes(before, after) {
  const changes = [];
  for (const [id, to] of Object.entries(after)) {
    const from = before[id];
    if (from !== to) changes.push({ id, from, to });
  }
  return changes;
}

/** Preferred order of the top-level groups in the settings menu. Unknown groups sort after these, alphabetically. */
export const GROUP_ORDER = ['conditions', 'stances', 'recover', 'talents', 'radiant', 'surges', 'dev'];

/**
 * The part of a group id before the first dot (`talents.agent` -> `talents`).
 * @param {string} group
 */
export function topGroup(group) {
  return group.split('.')[0];
}

/**
 * Groups features for the settings menu, in a stable order.
 * @template {{ id: string, group: string }} F
 * @param {F[]} features
 * @returns {Array<{ group: string, features: F[] }>}
 */
export function groupFeatures(features) {
  /** @type {Map<string, F[]>} */
  const byGroup = new Map();
  for (const feature of features) {
    const list = byGroup.get(feature.group) ?? [];
    list.push(feature);
    byGroup.set(feature.group, list);
  }
  const rank = (/** @type {string} */ group) => {
    const index = GROUP_ORDER.indexOf(topGroup(group));
    return index === -1 ? GROUP_ORDER.length : index;
  };
  return [...byGroup.entries()]
    .sort(([a], [b]) => rank(a) - rank(b) || a.localeCompare(b))
    .map(([group, list]) => ({
      group,
      features: [...list].sort((x, y) => x.id.localeCompare(y.id)),
    }));
}
