// @ts-check
/**
 * Actor markers as pure functions. No Foundry globals.
 *
 * A marker is a relationship the holder has toward another actor, such as "knows this one's motivation". The list of one
 * kind lives in an actor flag: `[{ target, scope, expires?, data? }]`. `scope` says when it ends: `scene` (the scene ends) or
 * `duration` (an expiry from rules/duration.js is reached). `data` is a small plain object a feature may attach (the size of a
 * command die, for example).
 */
import { hasExpired } from './duration.js';

/** @typedef {{ target: string, scope: 'scene' | 'duration', expires?: import('./duration.js').Expiry | null, data?: Record<string, string | number | boolean> }} Marker */

/** @param {unknown} raw @returns {Marker[]} */
export function normalizeMarkers(raw) {
  if (!Array.isArray(raw)) return [];
  return raw
    .filter((m) => m && typeof m.target === 'string' && (m.scope === 'scene' || m.scope === 'duration'))
    .map((m) => {
      const marker = /** @type {Marker} */ ({ target: m.target, scope: m.scope });
      if (m.expires) marker.expires = m.expires;
      if (m.data && typeof m.data === 'object' && !Array.isArray(m.data)) marker.data = m.data;
      return marker;
    });
}

/** @param {unknown} raw @param {string} target */
export const hasMarker = (raw, target) => normalizeMarkers(raw).some((m) => m.target === target);

/**
 * The list after adding a marker (an existing one for the same target is replaced).
 * @param {unknown} raw
 * @param {Marker} marker
 */
export function withMarker(raw, marker) {
  return [...normalizeMarkers(raw).filter((m) => m.target !== marker.target), marker];
}

/** @param {unknown} raw @param {string} target */
export const withoutMarker = (raw, target) => normalizeMarkers(raw).filter((m) => m.target !== target);

/** The markers a scene ending leaves behind: only `duration` ones. @param {unknown} raw */
export const afterSceneEnd = (raw) => normalizeMarkers(raw).filter((m) => m.scope !== 'scene');

/**
 * The markers a timing event leaves behind.
 * @param {unknown} raw
 * @param {import('./duration.js').TimingEvent} event
 */
export const afterEvent = (raw, event) => normalizeMarkers(raw).filter((m) => !(m.scope === 'duration' && hasExpired(m.expires, event)));
