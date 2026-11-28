// @ts-check
/**
 * Entry point. Wires the Foundry lifecycle hooks; features and services plug in from here.
 */
import { MODULE_ID, SETTINGS } from './constants.js';
import { registerSettings } from './settings.js';
import { api } from './api.js';
import { snapshotModes } from './core/modes.js';
import { registry } from './core/registry.js';
import { initRelay } from './core/relay.js';
import { DEV_FEATURES, FEATURES } from './features/index.js';
import { error, log } from './core/log.js';

Hooks.once('init', () => {
  registerSettings();
  initRelay();
  const mod = game.modules.get(MODULE_ID);
  if (mod) mod.api = api;
});

Hooks.once('setup', () => {
  const descriptors = [...FEATURES];
  if (game.settings.get(MODULE_ID, SETTINGS.devFeatures)) descriptors.push(...DEV_FEATURES);
  for (const descriptor of descriptors) {
    try {
      registry.register(descriptor);
    } catch (err) {
      error(`Could not register feature "${descriptor?.id}"`, err);
    }
  }
});

Hooks.once('ready', () => {
  snapshotModes();
  log(`ready (${game.modules.get(MODULE_ID)?.version ?? 'dev'}), ${registry.list().length} feature(s)`);
});
