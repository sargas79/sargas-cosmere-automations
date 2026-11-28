// @ts-check
/**
 * Entry point. Wires the Foundry lifecycle hooks; features and services plug in from here.
 */
import { MODULE_ID } from './constants.js';
import { registerSettings } from './settings.js';
import { api } from './api.js';
import { snapshotModes } from './core/modes.js';
import { log } from './core/log.js';

Hooks.once('init', () => {
  registerSettings();
  const mod = game.modules.get(MODULE_ID);
  if (mod) mod.api = api;
});

Hooks.once('ready', () => {
  snapshotModes();
  log(`ready (${game.modules.get(MODULE_ID)?.version ?? 'dev'})`);
});
