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
  /**
   * `{ actor, roller, message, outcome: 'failure' | 'success' | 'unknown', total, complications, skillId, attributeId, isAttack, addButton }`, fired for
   * every d20 test card and each character the viewing user could help with (`actor`), on that user's client. `addButton({ id, label, icon?, run })`
   * puts a button on the card (core/ally-tests.js).
   */
  allyTest: `${MODULE_ID}.allyTest`,
  /** `{ user, message, candidates }`: an ally used Determined (the card button of the Determined condition); `candidates` are the other allies on the scene. */
  determinedUsed: `${MODULE_ID}.determinedUsed`,
  /** `{ actor, targets, condition, source }`: the Envoy's Rousing Presence took effect on `targets` (actors); talents add riders (features/talents/envoy/rousing-presence.js). */
  rousingPresence: `${MODULE_ID}.rousingPresence`,
  /** `{ actor, target }`: Steadfast Challenge left `target` Disoriented. */
  steadfastLanded: `${MODULE_ID}.steadfastLanded`,
  /** `{ actor, target }`: `actor` pacified `target` (marker `pacified`). */
  pacified: `${MODULE_ID}.pacified`,
  /** `{ actor, quarry }`: the actor's quarry dropped to 0 health (core/quarry.js); `actor` is the Hunter. */
  quarryDown: `${MODULE_ID}.quarryDown`,
  /** `{ actor, ally, message, complication }`: an ally said they raised the stakes instead of rolling `actor`'s command die (core/command-die.js). */
  commandDieDeclined: `${MODULE_ID}.commandDieDeclined`,
  /** `{ actor, targets, size }`: the Leader's Decisive Command gave `targets` (actors) a command die of this size. */
  commandGiven: `${MODULE_ID}.commandGiven`,
  /** `{ actor, target }`: the Leader's Valiant Intervention took hold of `target`. */
  valiantLanded: `${MODULE_ID}.valiantLanded`,
  /** `{ actor, message, kind, attackTotal, item, offer }`: an attack card was drawn for a character who may react to it (core/reaction-defense.js); `actor` is the would-be defender. */
  reactionDefense: `${MODULE_ID}.reactionDefense`,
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
  /** `(item)`: a goal item reached its last level. */
  completeGoal: `${SYSTEM_ID}.completeGoal`,
  /** `(roll, source, config)`: a damage or healing roll is built (`preDamageRoll`) or evaluated (`damageRoll`); `source` is the item. */
  preDamageRoll: `${SYSTEM_ID}.preDamageRoll`,
  damageRoll: `${SYSTEM_ID}.damageRoll`,
  /** `(roll, actor)`: the d20 roll that decides an injury is built, before it is rolled. */
  preInjuryTypeRoll: `${SYSTEM_ID}.preInjuryTypeRoll`,
});

/** Modules this one cooperates with. */
export const COMPAT = Object.freeze({
  /** Supported system version: major.minor. */
  systemSupported: '3.1',
  systemMinimum: '3.1.0',
  handbookId: 'cosmere-rpg-stormlight-handbook',
  infusionId: 'sargas-cosmere-infusion',
});
