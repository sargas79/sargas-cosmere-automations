// @ts-check
/**
 * When a timed effect ends. Pure: no Foundry globals.
 *
 * Two kinds of duration exist:
 * - `phase`: counts rounds by phase. An effect applied during a phase lasts until that same phase starts again
 *   N rounds later (N = 1 means the same phase next round).
 * - `turnEnd`: lasts until the end of the affected character's next turn, fast or slow.
 * - `turnStart`: lasts until the start of the affected character's next turn.
 * - `scene`: lasts until the scene ends (the module's `sceneEnd` signal).
 *
 * An expiry is stored with the effect; `hasExpired` answers whether a timing event (a phase starting, or a turn
 * ending) makes it run out.
 */
import { PHASES, phaseIndex } from './phase.js';

/**
 * @typedef {import('./phase.js').Phase} Phase
 * @typedef {{ kind?: 'phase', round: number, phase: Phase }} PhaseExpiry
 * @typedef {{ kind: 'turnEnd', round: number }} TurnEndExpiry
 * @typedef {{ kind: 'turnStart', round: number }} TurnStartExpiry
 * @typedef {{ kind: 'scene' }} SceneExpiry
 * @typedef {PhaseExpiry | TurnEndExpiry | TurnStartExpiry | SceneExpiry} Expiry
 * @typedef {{ type: 'phaseStart', round: number, phase: Phase } | { type: 'turnEnd', round: number } | { type: 'turnStart', round: number } | { type: 'sceneEnd' }} TimingEvent
 */

/**
 * Expiry for an effect applied in `start.phase` of round `start.round`, lasting `rounds` rounds.
 * @param {{ round: number, phase: Phase }} start
 * @param {number} [rounds] Whole rounds, at least 1. Default 1.
 * @returns {PhaseExpiry}
 */
export function expiryAfter(start, rounds = 1) {
  const n = Math.max(1, Math.floor(rounds));
  return { kind: 'phase', round: start.round + n, phase: start.phase };
}

/**
 * Expiry for "until the end of your next turn". Which turn is "next" depends on where the affected character's own
 * turn stands in the round the effect is applied.
 * @param {{ round: number, ownTurn: 'before' | 'during' | 'after' }} start
 *   `before`: the character has not acted yet this round, so the next turn is this round's.
 *   `during`: applied on the character's own turn, so the next turn is next round's.
 *   `after`: the character already acted this round, so the next turn is next round's.
 * @returns {TurnEndExpiry}
 */
export function expiryAtNextTurnEnd({ round, ownTurn }) {
  return { kind: 'turnEnd', round: ownTurn === 'before' ? round : round + 1 };
}

/**
 * Expiry for "until the end of your turn": the turn that is running, or the next one when the character's turn is not
 * running (it has not come yet this round, or is over).
 * @param {{ round: number, ownTurn: 'before' | 'during' | 'after' }} start Same reading of `ownTurn` as `expiryAtNextTurnEnd`.
 * @returns {TurnEndExpiry}
 */
export function expiryAtThisTurnEnd({ round, ownTurn }) {
  return { kind: 'turnEnd', round: ownTurn === 'after' ? round + 1 : round };
}

/**
 * Expiry for "until the start of your next turn". Same reading of `ownTurn` as `expiryAtNextTurnEnd`.
 * @param {{ round: number, ownTurn: 'before' | 'during' | 'after' }} start
 * @returns {TurnStartExpiry}
 */
export function expiryAtNextTurnStart({ round, ownTurn }) {
  return { kind: 'turnStart', round: ownTurn === 'before' ? round : round + 1 };
}

/**
 * Expiry for "until the end of the next round": the first phase start of the round after the next one.
 * @param {number} round The round the effect begins in.
 * @returns {PhaseExpiry}
 */
export const expiryAtNextRoundEnd = (round) => ({ kind: 'phase', round: round + 2, phase: PHASES[0] });

/**
 * Expiry for "until the end of the scene".
 * @returns {SceneExpiry}
 */
export const expiryAtSceneEnd = () => ({ kind: 'scene' });

/**
 * Does this timing event end the effect?
 * Phase expiry reacts to `phaseStart` events; turn-end expiry to `turnEnd` events of the affected character
 * (the caller passes only that character's turn ends).
 * @param {Expiry | null | undefined} expiry
 * @param {TimingEvent} event
 */
export function hasExpired(expiry, event) {
  if (!expiry) return false;
  if (expiry.kind === 'scene') return event.type === 'sceneEnd';
  if (expiry.kind === 'turnStart') {
    return event.type === 'turnStart' && event.round >= expiry.round;
  }
  if (expiry.kind === 'turnEnd') {
    return event.type === 'turnEnd' && event.round >= expiry.round;
  }
  if (event.type !== 'phaseStart') return false;
  if (event.round > expiry.round) return true;
  return event.round === expiry.round && phaseIndex(event.phase) >= phaseIndex(expiry.phase);
}
