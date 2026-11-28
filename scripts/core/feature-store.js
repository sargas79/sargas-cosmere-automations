// @ts-check
/**
 * The list of registered feature descriptors. No Foundry globals: the settings menu, the registry and the tests all
 * read from here. Hook binding and dispatch live in registry.js.
 */
import { normalizeDescriptor, validateDescriptor } from '../rules/feature-descriptor.js';

/** @typedef {ReturnType<typeof normalizeDescriptor>} Feature */

/** @type {Map<string, Feature>} */
const features = new Map();

/** @type {Set<(feature: Feature) => void>} */
const listeners = new Set();

/**
 * Adds a descriptor. Throws on an invalid or duplicate descriptor so mistakes show up at load time.
 * @param {import('../rules/feature-descriptor.js').FeatureDescriptor} descriptor
 * @param {{ knownHooks?: string[] }} [options]
 * @returns {Feature}
 */
export function addFeature(descriptor, options = {}) {
  const errors = validateDescriptor(descriptor, options);
  if (errors.length) throw new Error(`Invalid feature "${descriptor?.id ?? '?'}": ${errors.join('; ')}`);
  if (features.has(descriptor.id)) throw new Error(`Feature "${descriptor.id}" is already registered`);
  const feature = normalizeDescriptor(descriptor);
  features.set(feature.id, feature);
  for (const listener of listeners) listener(feature);
  return feature;
}

/**
 * @param {string} id
 * @returns {boolean} true when a feature was removed
 */
export function removeFeature(id) {
  return features.delete(id);
}

/** @param {string} id */
export function getFeature(id) {
  return features.get(id);
}

/** @returns {Feature[]} */
export function listFeatures() {
  return [...features.values()];
}

/** Calls `listener` for every feature registered from now on. @param {(feature: Feature) => void} listener */
export function onFeatureAdded(listener) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

/** Test helper: forget everything. */
export function clearFeatures() {
  features.clear();
  listeners.clear();
}
