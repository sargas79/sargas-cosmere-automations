// @ts-check
/**
 * Every shipped feature descriptor. Milestones add their files to `FEATURES`; `DEV_FEATURES` only register
 * when the developer setting is on.
 */
import { devSample } from './dev-sample.js';
import { afflicted } from './conditions/afflicted.js';

/** @type {import('../rules/feature-descriptor.js').FeatureDescriptor[]} */
export const FEATURES = [afflicted];

/** @type {import('../rules/feature-descriptor.js').FeatureDescriptor[]} */
export const DEV_FEATURES = [devSample];
