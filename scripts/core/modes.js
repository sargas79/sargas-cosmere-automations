// @ts-check
/**
 * Reading and writing the per-feature mode map (a world setting). `getMode` is what the registry and every
 * feature use; it reads the setting on each call, so a change applies without a reload.
 */
import { MODES, MODULE_HOOKS, MODULE_ID, SETTINGS } from '../constants.js';
import { getFeature, listFeatures } from './feature-store.js';
import { diffModes, fillModes, overridesFromMap, resolveMode, sanitizeOverrides } from '../rules/modes.js';

/** Effective modes as of the last change, used to tell which features changed. @type {Record<string, import('../rules/modes.js').Mode>} */
let lastModes = {};

/** Stored overrides: only the modes that differ from a feature's default. */
export function getOverrides() {
  return sanitizeOverrides(game.settings.get(MODULE_ID, SETTINGS.featureModes));
}

/**
 * The mode a feature runs in right now. A feature that is not registered counts as off.
 * @param {string} featureId
 * @returns {import('../rules/modes.js').Mode}
 */
export function getMode(featureId) {
  const feature = getFeature(featureId);
  if (!feature) return MODES.OFF;
  return resolveMode(getOverrides(), feature);
}

/** Every registered feature with its effective mode. */
export function getModeMap() {
  return fillModes(listFeatures(), getOverrides());
}

/**
 * Saves a full or partial `{ featureId: mode }` map. Entries equal to a feature's default are not stored.
 * @param {Record<string, string>} map
 */
export async function setModes(map) {
  const merged = { ...getModeMap(), ...map };
  const next = overridesFromMap(merged, listFeatures());
  // Keep overrides of features that are not registered right now (for example a disabled dev feature).
  const known = new Set(listFeatures().map((f) => f.id));
  for (const [id, mode] of Object.entries(getOverrides())) {
    if (!known.has(id)) next[id] = mode;
  }
  await game.settings.set(MODULE_ID, SETTINGS.featureModes, next);
}

/**
 * @param {string} featureId
 * @param {string} mode
 */
export async function setMode(featureId, mode) {
  await setModes({ [featureId]: mode });
}

/** Back to every feature's default mode. */
export async function resetModes() {
  await game.settings.set(MODULE_ID, SETTINGS.featureModes, {});
}

/** True when every prompt should go to the GM instead of the owning player. */
export function promptsToGM() {
  return !!game.settings.get(MODULE_ID, SETTINGS.promptsToGM);
}

/** Remembers the current modes as the baseline for change detection. Call once features are registered. */
export function snapshotModes() {
  lastModes = getModeMap();
}

/** The mode setting changed (on any client): announce which features switched. */
export function handleModesChanged() {
  const next = getModeMap();
  for (const { id, from, to } of diffModes(lastModes, next)) {
    // A feature missing from the snapshot was registered late; compare against its default instead.
    const previous = from ?? getFeature(id)?.defaultMode;
    if (previous !== to) Hooks.callAll(MODULE_HOOKS.modeChanged, id, to, previous);
  }
  lastModes = next;
}
