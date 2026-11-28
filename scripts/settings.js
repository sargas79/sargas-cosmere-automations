// @ts-check
/**
 * Settings registration: the per-feature mode map, "send all prompts to the GM", a developer switch,
 * and the Automation settings menu. Reading and writing the modes lives in core/modes.js.
 */
import { MODULE_ID, SETTINGS } from './constants.js';
import { handleModesChanged } from './core/modes.js';
import { AutomationSettingsApp } from './apps/automation-settings.js';

/** Registers every setting and menu. Called once from the `init` hook. */
export function registerSettings() {
  game.settings.register(MODULE_ID, SETTINGS.featureModes, {
    scope: 'world',
    config: false,
    type: Object,
    default: {},
    onChange: handleModesChanged,
  });

  game.settings.register(MODULE_ID, SETTINGS.promptsToGM, {
    name: 'SARGAS_CA.Settings.PromptsToGM.Name',
    hint: 'SARGAS_CA.Settings.PromptsToGM.Hint',
    scope: 'world',
    config: true,
    type: Boolean,
    default: false,
  });

  game.settings.register(MODULE_ID, SETTINGS.devFeatures, {
    name: 'SARGAS_CA.Settings.DevFeatures.Name',
    hint: 'SARGAS_CA.Settings.DevFeatures.Hint',
    scope: 'client',
    config: true,
    type: Boolean,
    default: false,
    requiresReload: true,
  });

  game.settings.register(MODULE_ID, SETTINGS.compatAck, {
    scope: 'client',
    config: false,
    type: String,
    default: '',
  });

  game.settings.registerMenu(MODULE_ID, 'automationSettings', {
    name: 'SARGAS_CA.Settings.Menu.Name',
    label: 'SARGAS_CA.Settings.Menu.Label',
    hint: 'SARGAS_CA.Settings.Menu.Hint',
    icon: 'fa-solid fa-sliders',
    type: AutomationSettingsApp,
    restricted: true,
  });
}
