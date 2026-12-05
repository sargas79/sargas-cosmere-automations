// @ts-check
/**
 * The feature registry: keeps feature descriptors, binds each Foundry or system hook exactly once, and on every
 * hook call dispatches only to features that are not off, are not skipped by another module, and whose `match`
 * hits the actor concerned. One failing feature never affects another feature or the system.
 *
 * Nothing here touches Foundry globals at import time. Everything that needs Foundry is injected (or read lazily),
 * which is what lets the unit tests drive the registry with a fake `Hooks`.
 */
import { MODES, MODULE_HOOKS, SYSTEM_HOOKS } from '../constants.js';
import { addFeature, getFeature, listFeatures, removeFeature } from './feature-store.js';
import { actorHasMatch, findMatched, itemMatchesAny } from './match.js';
import { getMode } from './modes.js';
import { isActiveGM, isModuleActive } from './env.js';
import { error as logError } from './log.js';

/**
 * How each hook key a descriptor may use maps to a Foundry event, and how to find the actors it concerns.
 * `pre` hooks are called with `Hooks.call`: a handler returning `false` cancels the action.
 *
 * Module hooks (turn, phase, round, scene) pass one payload object. Payloads carry either `actor` or `actors`.
 * @typedef {{ actor?: any, item?: any, [key: string]: any }} Subject
 * @typedef {{ event: string, pre: boolean, gmOnly?: boolean, subjects: (args: any[]) => Subject[] }} HookAdapter
 */

/** @param {any} payload @returns {Subject[]} */
function payloadSubjects(payload) {
  if (!payload) return [];
  if (payload.actor) return [{ ...payload, actor: payload.actor }];
  return (payload.actors ?? []).map((/** @type {any} */ actor) => ({ ...payload, actor }));
}

/** Unique actors of a combat's combatants. @param {any} combat */
function combatActors(combat) {
  const seen = new Set();
  /** @type {any[]} */
  const actors = [];
  for (const combatant of combat?.combatants ?? []) {
    const actor = combatant.actor;
    if (actor && !seen.has(actor)) {
      seen.add(actor);
      actors.push(actor);
    }
  }
  return actors;
}

/** @param {any} roll @param {any} source Actor (skill rolls) or item (item rolls). @param {any} config */
function rolledSubjects(roll, source, config) {
  const isActor = source?.documentName === 'Actor';
  const actor = isActor ? source : (config?.actor ?? source?.actor ?? null);
  return actor ? [{ actor, roll, item: isActor ? null : source, config }] : [];
}

/** The roller of a damage roll: the owner of the item it came from. @param {any} roll @param {any} source @param {any} config */
function damageSubjects(roll, source, config) {
  const actor = source?.documentName === 'Actor' ? source : (config?.actor ?? source?.actor ?? null);
  return actor ? [{ actor, roll, item: source?.documentName === 'Actor' ? null : source, config }] : [];
}

/** @type {Record<string, HookAdapter>} */
export const HOOK_ADAPTERS = {
  // Item use: (item, options)
  preUseItem: { event: SYSTEM_HOOKS.preUseItem, pre: true, subjects: ([item, options]) => [{ actor: item?.actor, item, options }] },
  useItem: { event: SYSTEM_HOOKS.useItem, pre: false, subjects: ([item, options]) => [{ actor: item?.actor, item, options }] },
  // Stances and other modes: (item)
  preModeActivateItem: { event: SYSTEM_HOOKS.preModeActivateItem, pre: true, subjects: ([item]) => [{ actor: item?.actor, item }] },
  modeActivateItem: { event: SYSTEM_HOOKS.modeActivateItem, pre: false, subjects: ([item]) => [{ actor: item?.actor, item }] },
  preModeDeactivateItem: { event: SYSTEM_HOOKS.preModeDeactivateItem, pre: true, subjects: ([item]) => [{ actor: item?.actor, item }] },
  modeDeactivateItem: { event: SYSTEM_HOOKS.modeDeactivateItem, pre: false, subjects: ([item]) => [{ actor: item?.actor, item }] },
  // Damage: (actor, damage) where damage = { calculated, dealt? }
  preApplyDamage: { event: SYSTEM_HOOKS.preApplyDamage, pre: true, subjects: ([actor, damage]) => [{ actor, damage }] },
  applyDamage: { event: SYSTEM_HOOKS.applyDamage, pre: false, subjects: ([actor, damage]) => [{ actor, damage }] },
  // Rest: (actor, 'short' | 'long')
  preRest: { event: SYSTEM_HOOKS.preRest, pre: true, subjects: ([actor, restType]) => [{ actor, restType }] },
  rest: { event: SYSTEM_HOOKS.rest, pre: false, subjects: ([actor, restType]) => [{ actor, restType }] },
  // The system's round hooks: (combat, { newRound } | { previousRound })
  combatRoundStart: {
    event: SYSTEM_HOOKS.combatRoundStart,
    pre: false,
    subjects: ([combat, options]) => combatActors(combat).map((actor) => ({ actor, combat, ...options })),
  },
  combatRoundEnd: {
    event: SYSTEM_HOOKS.combatRoundEnd,
    pre: false,
    subjects: ([combat, options]) => combatActors(combat).map((actor) => ({ actor, combat, ...options })),
  },
  // A status was added to an actor (any effect carrying statuses was created): (effect). Runs on the active GM client only,
  // because every client receives the document event. One subject per status the effect carries.
  statusApplied: {
    event: 'createActiveEffect',
    pre: false,
    gmOnly: true,
    subjects: ([effect]) => (effect?.parent?.documentName === 'Actor' ? Array.from(effect.statuses ?? []).map((status) => ({ actor: effect.parent, effect, status })) : []),
  },
  // A combatant is about to change (for example its turn speed): (combatant, changes, options, userId)
  preUpdateCombatant: {
    event: 'preUpdateCombatant',
    pre: true,
    subjects: ([combatant, changes, options, userId]) => [{ actor: combatant?.actor, combatant, changes, options, userId }],
  },
  // A token is about to move (a drag changes x or y): (token, changes, options, userId)
  preMoveToken: {
    event: 'preUpdateToken',
    pre: true,
    subjects: ([token, changes, options, userId]) => (changes && (Object.hasOwn(changes, 'x') || Object.hasOwn(changes, 'y')) ? [{ actor: token?.actor, token, changes, options, userId }] : []),
  },
  // A chat message was drawn: (message, html). The actor is the message's speaker.
  renderChatMessage: {
    event: 'renderChatMessageHTML',
    pre: false,
    subjects: ([message, html]) => [{ actor: message?.speakerActor ?? globalThis.ChatMessage?.getSpeakerActor?.(message?.speaker) ?? null, message, html }],
  },
  // An item was added to or removed from an actor: (item, options, userId). Runs only on the client of the user who made the change,
  // so a handler writes once. A removed item is already gone from the actor, so only features whose own item is still owned hear it.
  itemAdded: { event: 'createItem', pre: false, subjects: ([item, , userId]) => (item?.parent?.documentName === 'Actor' && userId === game.user?.id ? [{ actor: item.parent, item }] : []) },
  itemRemoved: { event: 'deleteItem', pre: false, subjects: ([item, , userId]) => (item?.parent?.documentName === 'Actor' && userId === game.user?.id ? [{ actor: item.parent, item }] : []) },
  // A combat started: (combat, updateData). Runs on the active GM client only, once per combatant actor.
  combatStart: {
    event: 'combatStart',
    pre: false,
    gmOnly: true,
    subjects: ([combat]) => combatActors(combat).map((actor) => ({ actor, combat })),
  },
  // A chat card button was pressed (the system's `chatMessageInteract`): (message, event). The subject is the actor who
  // made the card, `item` the item it came from (null for cards without one). A pre hook: return false to cancel the press.
  messageInteract: {
    event: SYSTEM_HOOKS.chatMessageInteract,
    pre: true,
    subjects: ([message, event]) => [{ actor: message?.actorSource ?? message?.speakerActor ?? null, item: message?.itemSource ?? null, message, event }],
  },
  // A goal was completed (the system's `completeGoal`): (goal). The subject is the actor that owns the goal item. Runs on the active GM
  // client only, because every client receives the update.
  goalCompleted: {
    event: SYSTEM_HOOKS.completeGoal,
    pre: false,
    gmOnly: true,
    subjects: ([goal]) => (goal?.parent?.documentName === 'Actor' ? [{ actor: goal.parent, item: goal }] : []),
  },
  // An attack was resolved against a target (core/attack-outcome.js): `{ attacker, target, outcome, item, message }`.
  // `attackResolved` runs for features of the attacker, `attackResolvedAsTarget` for features of the target
  // ("when I am missed or hit"). `ctx.item` is the item that attacked.
  attackResolved: {
    event: MODULE_HOOKS.attackResolved,
    pre: false,
    subjects: ([payload]) => (payload?.attacker ? [{ ...payload, actor: payload.attacker }] : []),
  },
  attackResolvedAsTarget: {
    event: MODULE_HOOKS.attackResolved,
    pre: false,
    subjects: ([payload]) => (payload?.target ? [{ ...payload, actor: payload.target }] : []),
  },
  // A d20 test with targets was resolved against a target (core/attack-outcome.js), attack or not: `{ attacker, target,
  // outcome: 'hit' | 'miss', item, message, attributeId }`. The subject actor is the one who made the test.
  testResolved: {
    event: MODULE_HOOKS.testResolved,
    pre: false,
    subjects: ([payload]) => (payload?.attacker ? [{ ...payload, actor: payload.attacker }] : []),
  },
  // Envoy events fired by the talents themselves: `{ actor, ... }`.
  rousingPresence: { event: MODULE_HOOKS.rousingPresence, pre: false, subjects: ([payload]) => payloadSubjects(payload) },
  steadfastLanded: { event: MODULE_HOOKS.steadfastLanded, pre: false, subjects: ([payload]) => payloadSubjects(payload) },
  pacified: { event: MODULE_HOOKS.pacified, pre: false, subjects: ([payload]) => payloadSubjects(payload) },
  // Leader events fired by the talents themselves: `{ actor, ... }`.
  commandDieDeclined: { event: MODULE_HOOKS.commandDieDeclined, pre: false, subjects: ([payload]) => payloadSubjects(payload) },
  commandGiven: { event: MODULE_HOOKS.commandGiven, pre: false, subjects: ([payload]) => payloadSubjects(payload) },
  valiantLanded: { event: MODULE_HOOKS.valiantLanded, pre: false, subjects: ([payload]) => payloadSubjects(payload) },
  // A Hunter's quarry dropped to 0 health (core/quarry.js): `{ actor, quarry }`, the subject actor is the Hunter.
  quarryDown: { event: MODULE_HOOKS.quarryDown, pre: false, subjects: ([payload]) => payloadSubjects(payload) },
  // A d20 test card was drawn for a character who might help the roller (core/ally-tests.js): the subject actor is the
  // would-be helper, `roller` the one who rolled.
  allyTest: { event: MODULE_HOOKS.allyTest, pre: false, subjects: ([payload]) => (payload?.actor ? [payload] : []) },
  // An attack card was drawn for a character who may react before the hit lands (core/reaction-defense.js): the subject actor is the
  // would-be defender; the handler calls `ctx.offer({...})` to put a button on the card.
  reactionDefense: { event: MODULE_HOOKS.reactionDefense, pre: false, subjects: ([payload]) => (payload?.actor ? [payload] : []) },
  // An ally used Determined: one subject per other ally on the scene (`actor`), `user` is who used it.
  determinedUsed: {
    event: MODULE_HOOKS.determinedUsed,
    pre: false,
    subjects: ([payload]) => (payload?.candidates ?? []).map((/** @type {any} */ actor) => ({ ...payload, actor })),
  },
  // A skill or item d20 roll was evaluated: (roll, source, config). The subject is the roller.
  skillRolled: { event: SYSTEM_HOOKS.skillRoll, pre: false, subjects: ([roll, source, config]) => rolledSubjects(roll, source, config) },
  itemRolled: { event: SYSTEM_HOOKS.itemRoll, pre: false, subjects: ([roll, source, config]) => rolledSubjects(roll, source, config) },
  // A damage or healing roll was built (before it is rolled) or evaluated (before the card reads it): (roll, source, config). The
  // subject is the owner of the item that rolled; `ctx.roll` can be edited in place.
  preDamageRolled: { event: SYSTEM_HOOKS.preDamageRoll, pre: false, subjects: ([roll, source, config]) => damageSubjects(roll, source, config) },
  damageRolled: { event: SYSTEM_HOOKS.damageRoll, pre: false, subjects: ([roll, source, config]) => damageSubjects(roll, source, config) },
  // The injury roll of a character is about to be rolled: (roll, actor). `ctx.roll` can take another term.
  preInjuryRoll: { event: SYSTEM_HOOKS.preInjuryTypeRoll, pre: false, subjects: ([roll, actor]) => (actor ? [{ actor, roll }] : []) },
  // This module's timing hooks (fired on the active GM client): (payload)
  turnStart: { event: MODULE_HOOKS.turnStart, pre: false, subjects: ([payload]) => payloadSubjects(payload) },
  turnEnd: { event: MODULE_HOOKS.turnEnd, pre: false, subjects: ([payload]) => payloadSubjects(payload) },
  phaseStart: { event: MODULE_HOOKS.phaseStart, pre: false, subjects: ([payload]) => payloadSubjects(payload) },
  roundStart: { event: MODULE_HOOKS.roundStart, pre: false, subjects: ([payload]) => payloadSubjects(payload) },
  sceneEnd: { event: MODULE_HOOKS.sceneEnd, pre: false, subjects: ([payload]) => payloadSubjects(payload) },
};

/**
 * @typedef {Object} RegistryDeps
 * @property {(id: string) => 'auto' | 'prompt' | 'off'} [getMode]
 * @property {(moduleId: string) => boolean} [isModuleActive]
 * @property {() => boolean} [isActiveGM] Whether this client is the active GM (for hooks that only that client handles).
 * @property {{ on: (event: string, handler: (...args: any[]) => any) => unknown }} [hooks] Defaults to the global `Hooks`.
 * @property {(message: string, error: unknown) => void} [onError]
 * @property {(ctx: any) => void} [bindContext] Adds helpers (prompt, relay, effects...) to every handler context.
 */

/**
 * @param {RegistryDeps} [deps]
 */
export function createRegistry(deps = {}) {
  const modeOf = deps.getMode ?? getMode;
  const moduleActive = deps.isModuleActive ?? isModuleActive;
  const activeGM = deps.isActiveGM ?? isActiveGM;
  const onError = deps.onError ?? ((message, err) => logError(message, err));
  /** @type {(ctx: any) => void} */
  let bindContext = deps.bindContext ?? (() => {});

  /** Hook keys already bound to Foundry. @type {Set<string>} */
  const bound = new Set();
  const knownHooks = Object.keys(HOOK_ADAPTERS);

  const hooksApi = () => deps.hooks ?? Hooks;

  /**
   * Whether a feature may run now: not off, and none of the modules in `skipIf` is active.
   * @param {import('./feature-store.js').Feature} feature
   */
  function isActive(feature) {
    if (modeOf(feature.id) === MODES.OFF) return false;
    return !feature.skipIf.some((moduleId) => moduleActive(moduleId));
  }

  /**
   * Calls a feature function in isolation: errors are logged, async rejections too.
   * @param {import('./feature-store.js').Feature} feature
   * @param {string} what
   * @param {Function} fn
   * @param {any[]} args
   */
  function safeCall(feature, what, fn, args) {
    try {
      const result = fn(...args);
      if (result && typeof result.then === 'function') {
        result.then(undefined, (/** @type {unknown} */ err) => onError(`Feature "${feature.id}" ${what} failed`, err));
        return undefined;
      }
      return result;
    } catch (err) {
      onError(`Feature "${feature.id}" ${what} failed`, err);
      return undefined;
    }
  }

  /**
   * Runs the handlers for a hook key. Returns `false` when a pre-hook handler asked to cancel.
   * @param {string} key
   * @param {any[]} args The arguments Foundry passed to the hook.
   */
  function dispatch(key, args) {
    const adapter = HOOK_ADAPTERS[key];
    if (!adapter) return undefined;
    if (adapter.gmOnly && !activeGM()) return undefined;

    /** @type {Subject[]} */
    let subjects;
    try {
      subjects = adapter.subjects(args);
    } catch (err) {
      onError(`Could not read the arguments of hook "${key}"`, err);
      return undefined;
    }

    let cancelled = false;
    for (const feature of listFeatures()) {
      const handler = feature.hooks[key];
      if (!handler || !isActive(feature)) continue;
      for (const subject of subjects) {
        const { actor, item } = subject;
        if (!actor || !actorHasMatch(actor, feature.match)) continue;
        if (feature.hookSubject === 'item' && item && !itemMatchesAny(item, feature.match)) continue;
        const ctx = {
          ...subject,
          feature,
          hookKey: key,
          mode: modeOf(feature.id),
          matched: findMatched(actor, feature.match),
          args,
        };
        try {
          bindContext(ctx);
        } catch (err) {
          onError(`Feature "${feature.id}" context setup failed`, err);
          continue;
        }
        const result = safeCall(feature, `hook "${key}"`, handler, [ctx]);
        if (adapter.pre && result === false) cancelled = true;
      }
    }
    return adapter.pre && cancelled ? false : undefined;
  }

  /** Binds a hook key to Foundry, once. @param {string} key */
  function bind(key) {
    if (bound.has(key)) return;
    const adapter = HOOK_ADAPTERS[key];
    if (!adapter) return;
    bound.add(key);
    hooksApi().on(adapter.event, (/** @type {any[]} */ ...args) => dispatch(key, args));
  }

  return {
    /**
     * Registers a descriptor and binds the hooks it uses. Throws when the descriptor is invalid or a duplicate.
     * @param {import('../rules/feature-descriptor.js').FeatureDescriptor} descriptor
     */
    register(descriptor) {
      const feature = addFeature(descriptor, { knownHooks });
      for (const key of Object.keys(feature.hooks)) bind(key);
      return feature;
    },
    /** @param {string} id */
    unregister(id) {
      return removeFeature(id);
    },
    get: getFeature,
    list: listFeatures,
    isActive,
    /** Features that are on and not skipped right now. */
    activeFeatures() {
      return listFeatures().filter(isActive);
    },
    dispatch,
    /** Hook keys bound so far. */
    boundHooks() {
      return [...bound];
    },
    knownHooks() {
      return [...knownHooks];
    },
    /**
     * Calls a feature function in isolation (also used by the roll modifier pipeline).
     * @param {import('./feature-store.js').Feature} feature
     * @param {string} what
     * @param {Function} fn
     * @param {any[]} args
     */
    safeCall,
    /**
     * Calls a descriptor function (such as `rollMods`) on every active feature that applies to the actor, and
     * returns what each one returned as a flat list. Modes `auto` and `prompt` both count; `off` and skipped
     * features do not. A feature that throws is logged and contributes nothing.
     * @param {'rollMods' | 'targetRollMods' | 'consumptionMods' | 'plotDieActions' | 'ignoresConditions'} prop
     * @param {any} actor
     * @param {Record<string, any>} [extra] Added to the context the function receives.
     * @returns {Array<{ feature: import('./feature-store.js').Feature, modifier: any }>}
     */
    collect(prop, actor, extra = {}) {
      /** @type {Array<{ feature: import('./feature-store.js').Feature, modifier: any }>} */
      const collected = [];
      if (!actor) return collected;
      for (const feature of listFeatures()) {
        const fn = feature[prop];
        if (typeof fn !== 'function' || !isActive(feature) || !actorHasMatch(actor, feature.match)) continue;
        const ctx = { ...extra, feature, hookKey: prop, mode: modeOf(feature.id), actor, matched: findMatched(actor, feature.match) };
        try {
          bindContext(ctx);
        } catch (err) {
          onError(`Feature "${feature.id}" context setup failed`, err);
          continue;
        }
        const result = safeCall(feature, prop, fn, [ctx]);
        if (result === undefined || result === null || result === false) continue;
        for (const modifier of Array.isArray(result) ? result : [result]) collected.push({ feature, modifier });
      }
      return collected;
    },
    /**
     * The managed effects every feature with `effects` wants on this actor right now. A feature that is off, skipped
     * or does not match the actor wants none (so its leftovers get removed).
     * @param {any} actor
     * @returns {Array<{ feature: import('./feature-store.js').Feature, specs: any[] }>}
     */
    effectsFor(actor) {
      /** @type {Array<{ feature: import('./feature-store.js').Feature, specs: any[] }>} */
      const out = [];
      for (const feature of listFeatures()) {
        if (feature.effects === undefined) continue;
        /** @type {any[]} */
        let specs = [];
        if (actor && isActive(feature) && actorHasMatch(actor, feature.match)) {
          const ctx = { feature, hookKey: 'effects', mode: modeOf(feature.id), actor, matched: findMatched(actor, feature.match) };
          try {
            bindContext(ctx);
            const result = typeof feature.effects === 'function' ? safeCall(feature, 'effects', feature.effects, [ctx]) : feature.effects;
            specs = result ? (Array.isArray(result) ? result : [result]) : [];
          } catch (err) {
            onError(`Feature "${feature.id}" effects failed`, err);
          }
        }
        out.push({ feature, specs });
      }
      return out;
    },
    /** Sets the function that adds helpers to every handler context. @param {(ctx: any) => void} fn */
    setContextBinder(fn) {
      bindContext = fn;
    },
  };
}

/** The registry the module uses. */
export const registry = createRegistry();
