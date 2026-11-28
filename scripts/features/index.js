// @ts-check
/**
 * Every shipped feature descriptor. Milestones add their files to `FEATURES`; `DEV_FEATURES` only register
 * when the developer setting is on.
 */
import { devSample } from './dev-sample.js';
import { afflicted } from './conditions/afflicted.js';
import { determined } from './conditions/determined.js';
import { disoriented } from './conditions/disoriented.js';
import { empowered } from './conditions/empowered.js';

/** @type {import('../rules/feature-descriptor.js').FeatureDescriptor[]} */
export const FEATURES = [afflicted, determined, disoriented, empowered];

/** @type {import('../rules/feature-descriptor.js').FeatureDescriptor[]} */
export const DEV_FEATURES = [devSample];
