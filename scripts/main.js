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
import { initPrompt, prompt } from './core/prompt.js';
import { initEffects } from './core/effects.js';
import { initTiming } from './core/timing.js';
import { initRollMods } from './core/roll-mods.js';
import { initConditionCards } from './core/condition-cards.js';
import { initConsumption } from './core/consumption.js';
import { initInvestiture } from './core/investiture.js';
import { initAttackOutcome } from './core/attack-outcome.js';
import { initSceneUses } from './core/scene-uses.js';
import { initUses } from './core/uses.js';
import { initMarkers } from './core/markers.js';
import { initPlotDie } from './core/plot-die.js';
import { initAllyTests } from './core/ally-tests.js';
import { initReactionDefense } from './core/reaction-defense.js';
import { initD20Pool } from './core/d20-pool.js';
import { initCommandDie } from './core/command-die.js';
import { initOutfit } from './core/outfit.js';
import { initCompanion } from './core/companion.js';
import { initInfusionBridge } from './core/infusion-bridge.js';
import { initSquire } from './core/squire.js';
import './core/injuries.js';
import { initQuarry } from './core/quarry.js';
import { initChatNotes } from './core/chat-notes.js';
import { initErudition } from './core/erudition.js';
import { eruditionOwned } from './features/talents/scholar/erudition.js';
import { initStatusSync } from './core/status-sync.js';
import { initConditionDialog } from './apps/condition-dialog.js';
import { checkCompat } from './core/compat.js';
import { DEV_FEATURES, FEATURES } from './features/index.js';
import { error, log } from './core/log.js';

Hooks.once('init', () => {
  registerSettings();
  initRelay();
  initPrompt();
  initEffects();
  initTiming();
  initRollMods();
  initStatusSync();
  initChatNotes();
  initConsumption();
  initInvestiture();
  initAttackOutcome();
  initSceneUses();
  initUses();
  initMarkers();
  initPlotDie();
  initAllyTests();
  initReactionDefense();
  initD20Pool();
  initCommandDie();
  initOutfit();
  initCompanion();
  initInfusionBridge();
  initSquire();
  initQuarry();
  initErudition(eruditionOwned);
  initConditionCards();
  initConditionDialog();
  const mod = game.modules.get(MODULE_ID);
  if (mod) mod.api = api;
});

Hooks.once('setup', () => {
  // Every feature handler gets `ctx.prompt(...)` already bound to its feature and actor.
  registry.setContextBinder((ctx) => {
    ctx.prompt = (/** @type {object} */ options) => prompt({ actor: ctx.actor, ...options, featureId: ctx.feature.id });
  });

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
  checkCompat();
  log(`ready (${game.modules.get(MODULE_ID)?.version ?? 'dev'}), ${registry.list().length} feature(s)`);
});
