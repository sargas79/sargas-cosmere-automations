// @ts-check
/**
 * Turn, phase, round and scene signals for every feature.
 *
 * cosmere-rpg has no turn order. A combatant starts a turn when someone presses its activation button, which sets
 * `flags.cosmere-rpg.activated` (or `bossFastActivated` for a boss's extra fast turn) on the combatant. This service
 * watches those updates and the round counter, runs them through the pure state machine in rules/turn-tracker.js and
 * fires this module's hooks:
 *
 *   sargas-cosmere-automations.turnStart   { combat, combatant, actor, round, phase, speed }
 *   sargas-cosmere-automations.turnEnd     { combat, combatant, actor, round, phase, speed }
 *   sargas-cosmere-automations.phaseStart  { combat, round, phase, late, actors, combatActors }
 *   sargas-cosmere-automations.roundStart  { combat, round, actors }
 *   sargas-cosmere-automations.sceneEnd    { combat, round, reason, actors }
 *
 * They fire once, on the active GM client only. A turn ends when the next one starts, when the round changes, or
 * when the scene ends. A scene ends when the combat is deleted, or when the GM presses "End scene" (for scenes
 * without a combat).
 */
import { FLAGS, MODULE_HOOKS, MODULE_ID, SYSTEM_ID } from '../constants.js';
import { currentPhase, initialState, reduce } from '../rules/turn-tracker.js';
import { expiryAfter, expiryAtNextRoundEnd, expiryAtNextTurnEnd, expiryAtNextTurnStart, expiryAtThisTurnEnd } from '../rules/duration.js';
import { activationFromChanges, phaseOf, phasesOfCombatant, speedOfActivation } from '../rules/phase.js';
import { isActiveGM } from './env.js';
import { error, warn } from './log.js';

/** Query used by a GM client that is not the active GM to ask the active GM to end the scene. */
export const END_SCENE_QUERY = `${MODULE_ID}.endScene`;

/** In-memory tracker state per combat. The active GM keeps it; it is mirrored to a combat flag for hand-over. @type {Map<string, import('../rules/turn-tracker.js').TrackerState>} */
const trackers = new Map();

/** @param {any} combat */
function stateOf(combat) {
  let state = trackers.get(combat.id);
  if (!state) {
    // A different GM client may have been tracking before: pick up its mirrored state.
    const saved = combat.getFlag?.(MODULE_ID, FLAGS.timing);
    state = saved && typeof saved === 'object' ? { round: saved.round ?? null, open: saved.open ?? null, fired: saved.fired ?? [] } : initialState();
    trackers.set(combat.id, state);
  }
  return state;
}

/**
 * Round and phase a combat is in now, for effects that note where they begin.
 * @param {any} combat
 */
export function getPhaseInfo(combat) {
  const { phase } = currentPhase(stateOf(combat));
  return { round: combat.round ?? stateOf(combat).round ?? 1, phase };
}

/**
 * Where an actor's own turn stands in the current round: `before` it acted, or `after` (also while it is acting).
 * @param {any} combat
 * @param {any} actor
 * @returns {'before' | 'during' | 'after'}
 */
export function ownTurnPosition(combat, actor) {
  const combatant = Array.from(combat?.combatants ?? []).find((/** @type {any} */ c) => c.actor === actor || c.actor?.uuid === actor?.uuid);
  if (!combatant) return 'before';
  const open = stateOf(combat).open;
  if (open?.combatantId === /** @type {any} */ (combatant).id) return 'during';
  const c = /** @type {any} */ (combatant);
  return c.activated || c.bossFastActivated ? 'after' : 'before';
}

/**
 * The expiry "until the end of this actor's next turn" in the started combat the actor fights in, or null outside one.
 * @param {any} actor
 * @returns {import('../rules/duration.js').TurnEndExpiry | null}
 */
export function nextTurnEndExpiry(actor) {
  for (const combat of game.combats ?? []) {
    if (!combat.started || !Array.from(combat.combatants ?? []).some((/** @type {any} */ c) => c.actor?.uuid === actor?.uuid)) continue;
    return expiryAtNextTurnEnd({ round: getPhaseInfo(combat).round, ownTurn: ownTurnPosition(combat, actor) });
  }
  return null;
}

/**
 * The expiry "until the start of this actor's next turn" in the started combat the actor fights in, or null outside one.
 * @param {any} actor
 * @returns {import('../rules/duration.js').TurnStartExpiry | null}
 */
export function nextTurnStartExpiry(actor) {
  for (const combat of game.combats ?? []) {
    if (!combat.started || !Array.from(combat.combatants ?? []).some((/** @type {any} */ c) => c.actor?.uuid === actor?.uuid)) continue;
    return expiryAtNextTurnStart({ round: getPhaseInfo(combat).round, ownTurn: ownTurnPosition(combat, actor) });
  }
  return null;
}

/**
 * The expiry "until the end of your turn" in the started combat the actor fights in, or null outside one.
 * @param {any} actor
 * @returns {import('../rules/duration.js').TurnEndExpiry | null}
 */
export function thisTurnEndExpiry(actor) {
  for (const combat of game.combats ?? []) {
    if (!combat.started || !Array.from(combat.combatants ?? []).some((/** @type {any} */ c) => c.actor?.uuid === actor?.uuid)) continue;
    return expiryAtThisTurnEnd({ round: getPhaseInfo(combat).round, ownTurn: ownTurnPosition(combat, actor) });
  }
  return null;
}

/**
 * The expiry "until the end of the next round" in the started combat the actor fights in, or null outside one.
 * @param {any} actor
 * @returns {import('../rules/duration.js').PhaseExpiry | null}
 */
export function nextRoundEndExpiry(actor) {
  for (const combat of game.combats ?? []) {
    if (!combat.started || !Array.from(combat.combatants ?? []).some((/** @type {any} */ c) => c.actor?.uuid === actor?.uuid)) continue;
    return expiryAtNextRoundEnd(getPhaseInfo(combat).round);
  }
  return null;
}

/** Unique actors of a combat's combatants. @param {any} combat */
function actorsOf(combat) {
  return [...new Set(Array.from(combat?.combatants ?? []).map((/** @type {any} */ c) => c.actor).filter(Boolean))];
}

/** Actors of the combatants that take part in a phase. @param {any} combat @param {import('../rules/phase.js').Phase} phase */
function actorsInPhase(combat, phase) {
  const actors = new Set();
  for (const combatant of combat?.combatants ?? []) {
    const phases = phasesOfCombatant({ actorType: combatant.actor?.type, turnSpeed: combatant.turnSpeed ?? 'slow', isBoss: !!combatant.isBoss });
    if (combatant.actor && phases.includes(phase)) actors.add(combatant.actor);
  }
  return [...actors];
}

/**
 * Turns a signal from the state machine into a hook call.
 * @param {any} combat
 * @param {import('../rules/turn-tracker.js').Signal} signal
 * @param {any[]} fallbackActors Used for a scene end with no combat.
 */
function fire(combat, signal, fallbackActors = []) {
  const actors = combat ? actorsOf(combat) : fallbackActors;
  switch (signal.hook) {
    case 'turnStart':
    case 'turnEnd': {
      const combatant = combat?.combatants?.get(signal.combatantId) ?? null;
      Hooks.callAll(MODULE_HOOKS[signal.hook], {
        combat,
        combatant,
        actor: combatant?.actor ?? null,
        round: signal.round,
        phase: signal.phase,
        speed: signal.speed,
      });
      break;
    }
    case 'phaseStart':
      Hooks.callAll(MODULE_HOOKS.phaseStart, {
        combat,
        round: signal.round,
        phase: signal.phase,
        late: signal.late,
        actors: actorsInPhase(combat, signal.phase),
        combatActors: actors,
      });
      break;
    case 'roundStart':
      Hooks.callAll(MODULE_HOOKS.roundStart, { combat, round: signal.round, actors });
      break;
    case 'sceneEnd':
      Hooks.callAll(MODULE_HOOKS.sceneEnd, { combat, round: signal.round, reason: signal.reason, actors });
      break;
  }
}

/**
 * Feeds one event to the state machine of a combat and fires the resulting hooks.
 * @param {any} combat
 * @param {import('../rules/turn-tracker.js').TrackerEvent} event
 * @param {any[]} [fallbackActors]
 */
export function process(combat, event, fallbackActors = []) {
  const { state, signals } = reduce(stateOf(combat), event);
  trackers.set(combat.id, state);
  for (const signal of signals) {
    try {
      fire(combat, signal, fallbackActors);
    } catch (err) {
      error(`A ${signal.hook} listener failed`, err);
    }
  }
  return signals;
}

/** Mirrors the state to the combat so another GM client can take over. @param {any} combat */
function mirror(combat) {
  const state = trackers.get(combat.id);
  if (!state || combat.isOwner === false) return;
  combat.update({ [`flags.${MODULE_ID}.${FLAGS.timing}`]: state }).catch((/** @type {unknown} */ err) => warn('Could not save the timing state', err));
}

/* --- Foundry events --- */

/**
 * @param {any} combatant
 * @param {any} changes
 */
function onUpdateCombatant(combatant, changes) {
  if (!isActiveGM()) return;
  const slot = activationFromChanges(changes);
  const combat = combatant.parent;
  if (!slot || !combat?.started) return;

  const speed = speedOfActivation(slot, combatant.getFlag?.(SYSTEM_ID, 'turnSpeed') ?? combatant.turnSpeed ?? 'slow');
  const phase = phaseOf({ speed, actorType: combatant.actor?.type });
  process(combat, { type: 'activate', round: combat.round, combatantId: combatant.id, speed, phase });
  mirror(combat);
}

/**
 * @param {any} combat
 * @param {any} changes
 */
function onUpdateCombat(combat, changes) {
  if (!isActiveGM() || changes?.round === undefined) return;
  if (!(changes.round > 0)) {
    // The GM reset the combat to round 0.
    process(combat, { type: 'reset' });
  } else {
    process(combat, { type: 'round', round: changes.round });
  }
  mirror(combat);
}

/** @param {any} combat */
function onDeleteCombat(combat) {
  if (!isActiveGM()) return;
  process(combat, { type: 'end', reason: 'combatDeleted' });
  trackers.delete(combat.id);
}

/**
 * Ends the scene now: closes the open turn and fires `sceneEnd`. With a combat running, the combat stays but its
 * tracker starts over; without one, every token actor on the current scene is passed to the listeners.
 * Runs on the active GM client; from another GM client it asks the active GM.
 */
export async function endScene() {
  if (!game.user.isGM) {
    ui.notifications.warn('SARGAS_CA.Timing.GMOnly', { localize: true });
    return;
  }
  if (!isActiveGM()) {
    const gm = game.users.activeGM;
    if (gm) await gm.query(END_SCENE_QUERY, {}, { timeout: 10000 });
    return;
  }
  const combat = game.combat;
  if (combat) {
    process(combat, { type: 'end', reason: 'manual' });
    mirror(combat);
  } else {
    const actors = [...new Set(Array.from(canvas?.scene?.tokens ?? []).map((/** @type {any} */ t) => t.actor).filter(Boolean))];
    const signals = reduce(initialState(), { type: 'end', reason: 'manual' }).signals;
    for (const signal of signals) fire(null, signal, actors);
  }
  ui.notifications.info('SARGAS_CA.Timing.SceneEnded', { localize: true });
}

/** Hooks the Foundry events and adds the "End scene" button. Call once from the `init` hook. */
export function initTiming() {
  Hooks.on('updateCombatant', onUpdateCombatant);
  Hooks.on('updateCombat', onUpdateCombat);
  Hooks.on('deleteCombat', onDeleteCombat);
  CONFIG.queries[END_SCENE_QUERY] = async () => {
    if (isActiveGM()) await endScene();
    return { ok: isActiveGM() };
  };

  Hooks.on('getSceneControlButtons', (/** @type {any} */ controls) => {
    if (!game.user.isGM) return;
    const group = controls.tokens;
    if (!group?.tools) return;
    group.tools.sargasEndScene = {
      name: 'sargasEndScene',
      title: 'SARGAS_CA.Timing.EndScene',
      icon: 'fa-solid fa-flag-checkered',
      order: 100,
      button: true,
      visible: true,
      onChange: () => void endScene(),
    };
  });
}

/**
 * The expiry "this many rounds from now" in the started combat the actor fights in, or null outside one.
 * @param {any} actor
 * @param {number} rounds
 * @returns {import('../rules/duration.js').PhaseExpiry | null}
 */
export function roundsExpiry(actor, rounds) {
  for (const combat of game.combats ?? []) {
    if (!combat.started || !Array.from(combat.combatants ?? []).some((/** @type {any} */ c) => c.actor?.uuid === actor?.uuid)) continue;
    const { round, phase } = getPhaseInfo(combat);
    return expiryAfter({ round, phase }, rounds);
  }
  return null;
}
