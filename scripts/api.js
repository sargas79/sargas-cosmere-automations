// @ts-check
/**
 * The module API, available as `game.modules.get('sargas-cosmere-automations').api`.
 * It grows with each service; later features and other modules use it instead of importing files.
 */
import { addFeature, getFeature, listFeatures } from './core/feature-store.js';
import { getMode, getModeMap, resetModes, setMode, setModes } from './core/modes.js';

export const api = {
  /** Register a feature descriptor (see PLAN.md section 2). */
  addFeature,
  getFeature,
  listFeatures,
  /** Automation modes. */
  getMode,
  getModeMap,
  setMode,
  setModes,
  resetModes,
};
