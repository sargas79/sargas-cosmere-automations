// @ts-check
/**
 * Plot-die actions: buttons on a roll card that reroll the plot die or set it to a face, and redraw the card.
 *
 * Features offer actions through the descriptor function `plotDieActions(ctx)`, which returns one spec or a list:
 *
 *   { id, label, icon?, confirm?: { title, text }, run: async (handle) => void }
 *
 * `ctx` has `actor` (the character the button would be for), `message`, `rollIndex`, `face` (what the die shows now),
 * `state` (what was already done to this die, rules/plot-die.js), `roller` (the actor who made the roll) and `handle`.
 * `handle.reroll({ by })` rolls a fresh face and `handle.set(face, { by })` sets one; both rewrite the card's roll and its
 * total, record the change on the card and add a note. Which actors get buttons: the viewing user's character and the
 * controlled tokens they own, plus the actor who made the roll when the user owns it.
 *
 * The edit is made the way the system edits a roll in place (the terms are changed, the total recomputed and the message
 * updated); a card made by another user is written through the relay (operation `setPlotDie`). An attack outcome that was
 * already reported is not recomputed.
 */
import { MODULE_ID } from '../constants.js';
import { faceFromUniform, faceKind, normalizePlotState, activeResult, setActiveFace, sameSide, withinRange } from '../rules/plot-die.js';
import { isUuid } from '../rules/relay-validate.js';
import { askConfirm } from './dialogs.js';
import { registry } from './registry.js';
import { registerOperation, run as relayRun } from './relay.js';
import { error } from './log.js';

/** @param {any} term */
const isPlotTerm = (term) => !!term && (term.isPlotDie === true || term.denomination === 'p' || term.constructor?.DENOMINATION === 'p');

/**
 * The d20 rolls of a message that carry a plot die.
 * @param {any} message
 * @returns {Array<{ index: number, roll: any, term: any }>}
 */
export function plotRolls(message) {
  const found = [];
  const rolls = Array.from(message?.rolls ?? []);
  for (let index = 0; index < rolls.length; index++) {
    const roll = /** @type {any} */ (rolls[index]);
    const term = roll?.terms?.find(isPlotTerm);
    if (term && activeResult(term.results)) found.push({ index, roll, term });
  }
  return found;
}

/** The face a plot die shows now. @param {any} term */
export const currentFace = (term) => activeResult(term?.results)?.result ?? null;

/** @param {number} face */
function faceLabel(face) {
  return `${game.i18n.localize(`SARGAS_CA.PlotDie.Face.${faceKind(face)}`)} (${face})`;
}

/* --- Writing the card --- */

registerOperation('setPlotDie', {
  validate: (p) => {
    if (!isUuid(p?.messageUuid)) return 'messageUuid is required';
    if (!Number.isInteger(p.rollIndex) || p.rollIndex < 0) return 'rollIndex must be a whole number';
    if (!Number.isInteger(p.face) || p.face < 1 || p.face > 6) return 'face must be 1 to 6';
    if (!normalizePlotState(p.state)) return 'state is required';
    if (p.verb !== 'reroll' && p.verb !== 'set') return 'verb must be reroll or set';
    if (typeof p.name !== 'string' || p.name.length > 120) return 'name must be text';
    return null;
  },
  async canRunLocally(p) {
    const message = await fromUuid(p.messageUuid);
    return !!message?.canUserModify(game.user, 'update');
  },
  async run(p) {
    const message = await fromUuid(p.messageUuid);
    const roll = message?.rolls?.[p.rollIndex];
    const term = roll?.terms?.find(isPlotTerm);
    if (!message || !term) throw new Error('that card has no plot die');
    const change = setActiveFace(term, p.face);
    if (!change) throw new Error('the plot die has no active result');
    roll._total = roll._evaluateTotal();
    await message.update({
      rolls: message.rolls,
      [`flags.${MODULE_ID}.plotDie.${p.rollIndex}`]: p.state,
      [`flags.${MODULE_ID}.notes.plotDie-${p.rollIndex}`]: {
        key: p.verb === 'set' ? 'SARGAS_CA.PlotDie.NoteSet' : 'SARGAS_CA.PlotDie.NoteReroll',
        params: { name: p.name, from: faceLabel(change.from), to: faceLabel(change.to) },
        icon: 'fa-solid fa-dice-d6',
      },
    });
    return { from: change.from, to: change.to, total: roll.total };
  },
});

/**
 * What a feature's action can do to the die.
 * @param {any} message @param {number} rollIndex @param {any} actor @param {import('../rules/plot-die.js').PlotDieState | null} state
 */
function makeHandle(message, rollIndex, actor, state) {
  /**
   * @param {'reroll' | 'set'} verb @param {number} face @param {string | undefined} by
   */
  async function write(verb, face, by) {
    const next = { by: by ?? actor.uuid, kind: verb, rerolls: (state?.rerolls ?? 0) + (verb === 'reroll' ? 1 : 0) };
    const result = await relayRun('setPlotDie', { messageUuid: message.uuid, rollIndex, face, state: next, verb, name: actor.name ?? '' });
    if (!result.ok) throw new Error(result.error ?? 'could not change the plot die');
    return /** @type {{ from: number, to: number, total: number }} */ (result.result);
  }
  return {
    /** Rolls the plot die again. Resolves with what it was and what it became. @param {{ by?: string }} [options] */
    reroll: (options = {}) => write('reroll', faceFromUniform(CONFIG.Dice.randomUniform()), options.by),
    /** Sets the plot die to a face. @param {number} face @param {{ by?: string }} [options] */
    set: (face, options = {}) => write('set', face, options.by),
  };
}

/* --- Who can press a button --- */

/** The actors the viewing user may act for on this card. @param {any} message */
function candidateActors(message) {
  /** @type {Set<any>} */
  const actors = new Set();
  const add = (/** @type {any} */ actor) => {
    if (actor?.isOwner) actors.add(actor);
  };
  add(game.user?.character);
  for (const token of canvas?.tokens?.controlled ?? []) add(token.actor);
  add(message.speakerActor ?? message.actorSource);
  return [...actors];
}

/** The token of an actor on the current scene. @param {any} actor */
const tokenOf = (actor) => actor?.getActiveTokens?.()[0] ?? null;

/**
 * Distance in scene units (feet) between two actors' tokens, or null when either has no token here.
 * @param {any} a @param {any} b
 * @returns {number | null}
 */
export function distanceBetween(a, b) {
  const from = tokenOf(a);
  const to = tokenOf(b);
  if (!from || !to || !canvas?.grid) return null;
  try {
    return canvas.grid.measurePath([from.center, to.center]).distance;
  } catch {
    return null;
  }
}

/**
 * Is `other` a willing ally of `actor` within `range` feet? Allies are the actors whose tokens share a (non-neutral)
 * disposition; willingness is the player's choice to press the button.
 * @param {any} actor @param {any} other @param {number} range
 */
export function isAllyWithin(actor, other, range) {
  if (!actor || !other || actor.uuid === other.uuid) return false;
  const a = tokenOf(actor);
  const b = tokenOf(other);
  return sameSide(a?.document?.disposition, b?.document?.disposition) && withinRange(distanceBetween(actor, other), range);
}

/* --- Drawing the buttons --- */

/**
 * @param {any} message
 * @param {HTMLElement} html
 */
function renderActions(message, html) {
  try {
    const dice = plotRolls(message);
    if (!dice.length) return;
    const candidates = candidateActors(message);
    if (!candidates.length) return;
    const roller = message.speakerActor ?? message.actorSource ?? null;

    /** @type {Array<{ actor: any, spec: any, rollIndex: number, state: any }>} */
    const buttons = [];
    for (const { index, term } of dice) {
      const state = normalizePlotState(message.getFlag(MODULE_ID, `plotDie.${index}`));
      const face = currentFace(term);
      for (const actor of candidates) {
        const handle = makeHandle(message, index, actor, state);
        for (const { modifier } of registry.collect('plotDieActions', actor, { message, rollIndex: index, face, state, roller, handle })) {
          if (modifier && typeof modifier.run === 'function') buttons.push({ actor, spec: modifier, rollIndex: index, state });
        }
      }
    }
    if (!buttons.length) return;

    const target = html.querySelector('.message-content') ?? html;
    if (target.querySelector('.sargas-ca-plot-actions')) return;
    const row = document.createElement('div');
    row.className = 'sargas-ca-plot-actions';
    for (const { actor, spec, rollIndex, state } of buttons) {
      const button = document.createElement('button');
      button.type = 'button';
      if (spec.icon) {
        const icon = document.createElement('i');
        icon.className = spec.icon;
        button.append(icon, ' ');
      }
      button.append(candidates.length > 1 ? `${spec.label} (${actor.name})` : spec.label);
      button.addEventListener('click', (event) => {
        event.preventDefault();
        event.stopPropagation();
        for (const other of row.querySelectorAll('button')) other.disabled = true;
        void runAction(message, actor, spec, rollIndex, state);
      });
      row.append(button);
    }
    target.append(row);
  } catch (err) {
    error('Could not add the plot die buttons to a roll card', err);
  }
}

/**
 * @param {any} message @param {any} actor @param {any} spec @param {number} rollIndex @param {any} state
 */
async function runAction(message, actor, spec, rollIndex, state) {
  try {
    if (spec.confirm && !(await askConfirm(spec.confirm))) {
      void message.render?.(); // draws the buttons again
      return;
    }
    await spec.run(makeHandle(message, rollIndex, actor, state));
  } catch (err) {
    error('A plot die action failed', err);
    ui.notifications.error('SARGAS_CA.PlotDie.Failed', { localize: true });
    void message.render?.();
  }
}

/** Draws the buttons when a chat message renders. Call once from the `init` hook. */
export function initPlotDie() {
  Hooks.on('renderChatMessageHTML', renderActions);
}

/** Exposed for tests only. */
export const _testing = { plotRolls, renderActions };
