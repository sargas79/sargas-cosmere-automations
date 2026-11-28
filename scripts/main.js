// @ts-check
/**
 * Entry point. Wires the Foundry lifecycle hooks; features and services plug in from here.
 */
import { MODULE_ID } from './constants.js';
import { registerSettings } from './settings.js';
import { log } from './core/log.js';

Hooks.once('init', () => {
  registerSettings();
});

Hooks.once('ready', () => {
  log(`ready (${game.modules.get(MODULE_ID)?.version ?? 'dev'})`);
});
