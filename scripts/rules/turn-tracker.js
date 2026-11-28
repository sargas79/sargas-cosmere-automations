// @ts-check
/**
 * The turn tracker as a pure state machine: tracker events in, timing signals out. No Foundry globals.
 *
 * core/timing.js feeds it what Foundry reports (a combatant was activated, the round changed, the combat ended)
 * and fires this module's hooks for each signal it returns, so the order and the once-only guarantees are testable
 * without Foundry.
 *
 * Signals, in the order they are returned for one event:
 *   turnEnd   the previous turn ends (on a new activation, a new round, or the end of the scene)
 *   phaseStart a phase of the round begins; phases skipped over are announced too (`late: true`)
 *   turnStart the activated combatant's turn begins
 *   roundStart a new round begins
 *   sceneEnd  the combat was deleted or the GM ended the scene
 */
import { PHASES, phaseIndex } from './phase.js';

/**
 * @typedef {import('./phase.js').Phase} Phase
 *
 * @typedef {{ combatantId: string, speed: 'fast' | 'slow', phase: Phase }} OpenTurn
 * @typedef {{ round: number | null, open: OpenTurn | null, fired: Phase[] }} TrackerState
 *
 * @typedef {{ type: 'round', round: number }
 *   | { type: 'activate', round: number, combatantId: string, speed: 'fast' | 'slow', phase: Phase }
 *   | { type: 'end', reason: string }
 *   | { type: 'reset' }} TrackerEvent
 *
 * @typedef {{ hook: 'turnStart' | 'turnEnd', round: number, combatantId: string, speed: 'fast' | 'slow', phase: Phase }
 *   | { hook: 'phaseStart', round: number, phase: Phase, late: boolean }
 *   | { hook: 'roundStart', round: number }
 *   | { hook: 'sceneEnd', round: number | null, reason: string }} Signal
 */

/** @returns {TrackerState} */
export function initialState() {
  return { round: null, open: null, fired: [] };
}

/**
 * @param {TrackerState} state
 * @param {number} round
 * @returns {{ state: TrackerState, signals: Signal[] }}
 */
function advanceRound(state, round) {
  if (state.round === round) return { state, signals: [] };
  /** @type {Signal[]} */
  const signals = [];
  if (state.round !== null) {
    signals.push(...closeTurn(state));
    // Phases nobody acted in still count as having started, so effects that end "at the start of that phase" end.
    for (const phase of PHASES) {
      if (!state.fired.includes(phase)) signals.push({ hook: 'phaseStart', round: state.round, phase, late: true });
    }
  }
  signals.push({ hook: 'roundStart', round });
  return { state: { round, open: null, fired: [] }, signals };
}

/** @param {TrackerState} state @returns {Signal[]} */
function closeTurn(state) {
  if (!state.open || state.round === null) return [];
  return [{ hook: 'turnEnd', round: state.round, ...state.open }];
}

/**
 * @param {TrackerState} state
 * @param {TrackerEvent} event
 * @returns {{ state: TrackerState, signals: Signal[] }}
 */
export function reduce(state, event) {
  switch (event.type) {
    case 'round':
      return advanceRound(state, event.round);

    case 'activate': {
      // Catch up if a round change was missed (for example a different GM client took over).
      const { state: base, signals: caughtUp } = advanceRound(state, event.round);
      /** @type {Signal[]} */
      const signals = [...caughtUp];

      signals.push(...closeTurn(base));

      const fired = [...base.fired];
      const target = phaseIndex(event.phase);
      for (const phase of PHASES) {
        if (phaseIndex(phase) > target || fired.includes(phase)) continue;
        fired.push(phase);
        signals.push({ hook: 'phaseStart', round: event.round, phase, late: phase !== event.phase });
      }

      const open = { combatantId: event.combatantId, speed: event.speed, phase: event.phase };
      signals.push({ hook: 'turnStart', round: event.round, ...open });
      return { state: { round: event.round, open, fired }, signals };
    }

    case 'end': {
      /** @type {Signal[]} */
      const signals = [...closeTurn(state), { hook: 'sceneEnd', round: state.round, reason: event.reason }];
      return { state: initialState(), signals };
    }

    case 'reset':
      return { state: initialState(), signals: closeTurn(state) };

    default:
      return { state, signals: [] };
  }
}

/**
 * The phase a combat is in right now: the phase of the open turn, else the latest phase that started, else the first.
 * Used to note where an effect with a duration begins.
 * @param {TrackerState} state
 * @returns {{ round: number | null, phase: Phase }}
 */
export function currentPhase(state) {
  if (state.open) return { round: state.round, phase: state.open.phase };
  const last = PHASES.filter((phase) => state.fired.includes(phase)).pop();
  return { round: state.round, phase: last ?? PHASES[0] };
}
