// @ts-check
/** Shared identifiers. No Foundry globals are touched here, so tests can import this file. */

export const MODULE_ID = 'sargas-cosmere-automations';
export const SYSTEM_ID = 'cosmere-rpg';

/** Automation modes a feature can run in. */
export const MODES = Object.freeze({
  AUTO: 'auto',
  PROMPT: 'prompt',
  OFF: 'off',
});

/** @type {readonly string[]} */
export const MODE_LIST = Object.freeze([MODES.AUTO, MODES.PROMPT, MODES.OFF]);

/** World and client setting keys. */
export const SETTINGS = Object.freeze({
  featureModes: 'featureModes',
  promptsToGM: 'promptsToGM',
  devFeatures: 'devFeatures',
  /** Client setting: what the compatibility warning last covered, so it is not repeated on every reload. */
  compatAck: 'compatAck',
});

/** Flag keys below `flags.sargas-cosmere-automations`. */
export const FLAGS = Object.freeze({
  /** On an ActiveEffect: `{ feature, origin, key }` for effects this module manages. */
  effect: 'effect',
  /** On a ChatMessage: state of a prompt card. */
  prompt: 'prompt',
  /** On a Combat: timing bookkeeping that lets another GM client take over. */
  timing: 'timing',
});

/** Hooks this module fires (turn hooks on the active GM client, once). */
export const MODULE_HOOKS = Object.freeze({
  turnStart: `${MODULE_ID}.turnStart`,
  turnEnd: `${MODULE_ID}.turnEnd`,
  phaseStart: `${MODULE_ID}.phaseStart`,
  roundStart: `${MODULE_ID}.roundStart`,
  sceneEnd: `${MODULE_ID}.sceneEnd`,
  /** `{ attacker, target, outcome: 'hit' | 'miss' | 'graze', item, message }`, once per target, on the client that resolved the attack. */
  attackResolved: `${MODULE_ID}.attackResolved`,
  /** `{ attacker, target, outcome: 'hit' | 'miss', item, message, attributeId }`, once per target of any d20 test that has targets. */
  testResolved: `${MODULE_ID}.testResolved`,
  /** `(featureId, newMode, oldMode)`, fired on every client when the mode map changes. */
  modeChanged: `${MODULE_ID}.modeChanged`,
});

/** Hook names the cosmere-rpg system fires (prefix `cosmere-rpg.`). */
export const SYSTEM_HOOKS = Object.freeze({
  preUseItem: `${SYSTEM_ID}.preUseItem`,
  useItem: `${SYSTEM_ID}.useItem`,
  preApplyDamage: `${SYSTEM_ID}.preApplyDamage`,
  applyDamage: `${SYSTEM_ID}.applyDamage`,
  preRest: `${SYSTEM_ID}.preRest`,
  rest: `${SYSTEM_ID}.rest`,
  combatRoundStart: `${SYSTEM_ID}.combatRoundStart`,
  combatRoundEnd: `${SYSTEM_ID}.combatRoundEnd`,
  preModeActivateItem: `${SYSTEM_ID}.preModeActivateItem`,
  modeActivateItem: `${SYSTEM_ID}.modeActivateItem`,
  preModeDeactivateItem: `${SYSTEM_ID}.preModeDeactivateItem`,
  modeDeactivateItem: `${SYSTEM_ID}.modeDeactivateItem`,
  preSkillRoll: `${SYSTEM_ID}.preSkillRoll`,
  preItemRoll: `${SYSTEM_ID}.preItemRoll`,
  preAttackRoll: `${SYSTEM_ID}.preAttackRoll`,
  preAttackRollConfiguration: `${SYSTEM_ID}.preAttackRollConfiguration`,
  skillRoll: `${SYSTEM_ID}.skillRoll`,
  itemRoll: `${SYSTEM_ID}.itemRoll`,
  attackRoll: `${SYSTEM_ID}.attackRoll`,
  /** `(message, event)`: a chat card button was pressed. Returning false cancels the press. */
  chatMessageInteract: `${SYSTEM_ID}.chatMessageInteract`,
});

/** Modules this one cooperates with. */
export const COMPAT = Object.freeze({
  /** Supported system version: major.minor. */
  systemSupported: '3.1',
  systemMinimum: '3.1.0',
  handbookId: 'cosmere-rpg-stormlight-handbook',
  infusionId: 'sargas-cosmere-infusion',
});
