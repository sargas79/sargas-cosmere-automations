// @ts-check
/**
 * Command die (Decisive Command and the Leader talents built on it, Handbook pp. 99-103).
 *
 * A Leader gives an ally a die: `giveCommandDie(leader, ally)` puts the marker `command-die` on the ally (core/markers.js) with
 * the die size, held until the end of the ally's next turn (or the end of the scene outside a combat). On the ally's next
 * d20 test card an *Add command die* button rolls the die and adds it to the d20 roll's total, with a note on the card;
 * the marker is spent. The size is d4 plus one step for each of Demonstrative, Confident and Shrewd Command the Leader has
 * (rules/command-die.js).
 *
 * Those three talents also let the Leader add their own die for 1 focus on certain skills: the same card, a second button.
 * Cutthroat Tactics adds a third on a card that has a plot die: the ally may say they raised the stakes instead of rolling
 * the die; the module hook `commandDieDeclined` `{ actor, ally, message, complication }` then fires for the Leader's features.
 *
 * The die is added the way the system edits a roll in place (terms appended, total recomputed, `message.update({ rolls })`);
 * a card made by another user is written through the relay (operation `addCommandDie`). An attack outcome that was
 * already reported is not recomputed.
 */
import { MODULE_HOOKS, MODULE_ID, SYSTEM_ID } from '../constants.js';
import { HANDBOOK_IDS, matchFor } from '../data/handbook-ids.js';
import { OWN_DIE_COST, OWN_DIE_TALENTS, COMMAND_DIE_MARKER, checkCommandDie, dieAppliesToCard, dieFormula, dieKey, ownDieAllowed, readHeldDie, stepSize } from '../rules/command-die.js';
import { isTestCard } from '../rules/ally-tests.js';
import { isUuid } from '../rules/relay-validate.js';
import { faceKind } from '../rules/plot-die.js';
import { refundFocus, spendFocus } from './focus.js';
import { error } from './log.js';
import { actorHasMatch } from './match.js';
import { clearMarker, markedTargets, markerData, setMarker } from './markers.js';
import { currentFace, plotRolls } from './plot-die.js';
import { registry } from './registry.js';
import { registerOperation, run as relayRun } from './relay.js';
import { nextTurnEndExpiry } from './timing.js';

/** @param {string} key @param {Record<string, string | number>} [data] */
const t = (key, data) => (data ? game.i18n.format(key, data) : game.i18n.localize(key));

/** Is the talent switched on and owned by the actor? @param {any} actor @param {string} handbookKey */
function hasTalent(actor, handbookKey) {
  const feature = registry.get(handbookKey);
  return !!feature && registry.isActive(feature) && actorHasMatch(actor, matchFor(handbookKey));
}

/** The command talents (Demonstrative, Confident, Shrewd) the actor owns and has on. @param {any} actor */
export const commandTalents = (actor) => Object.keys(OWN_DIE_TALENTS).filter((key) => key in HANDBOOK_IDS && hasTalent(actor, key));

/**
 * The size of the command die a Leader gives or rolls.
 * @param {any} actor
 */
export const commandDieSize = (actor) => stepSize(commandTalents(actor).length);

/**
 * Gives an ally a command die from a Leader (replacing one the Leader gave them before).
 * @param {any} leader
 * @param {any} ally
 * @returns {Promise<{ ok: boolean, size: number }>}
 */
export async function giveCommandDie(leader, ally) {
  const size = commandDieSize(leader);
  const expires = nextTurnEndExpiry(ally);
  const ok = await setMarker(ally, COMMAND_DIE_MARKER, leader, { scope: expires ? 'duration' : 'scene', expires, data: { size, at: Date.now() } });
  return { ok, size };
}

/** Takes a die back (an undone Decisive Command). @param {any} leader @param {any} ally */
export const takeCommandDie = (leader, ally) => clearMarker(ally, COMMAND_DIE_MARKER, leader);

/**
 * The dice an actor holds: one per Leader who gave them one.
 * @param {any} actor
 * @returns {Array<{ leaderUuid: string, size: number, at: number }>}
 */
export function heldDice(actor) {
  /** @type {Array<{ leaderUuid: string, size: number, at: number }>} */
  const found = [];
  for (const leaderUuid of markedTargets(actor, COMMAND_DIE_MARKER)) {
    const die = readHeldDie(markerData(actor, COMMAND_DIE_MARKER, { uuid: leaderUuid }));
    if (die) found.push({ leaderUuid, ...die });
  }
  return found;
}

/* --- Writing the card --- */

/** @param {any} message */
const d20Of = (message) => message?.d20Rolls?.[0] ?? Array.from(message?.rolls ?? []).find((/** @type {any} */ r) => r?.terms?.[0]?.faces === 20);

registerOperation('addCommandDie', {
  validate: (p) => (isUuid(p?.messageUuid) ? checkCommandDie(p, null) : 'messageUuid is required'),
  async canRunLocally(p) {
    const message = await fromUuid(p.messageUuid);
    return !!message?.canUserModify(game.user, 'update');
  },
  async run(p) {
    const message = await fromUuid(p.messageUuid);
    if (!message) throw new Error('message not found');
    const problem = checkCommandDie(p, message.getFlag(MODULE_ID, 'commandDie'));
    if (problem) throw new Error(problem);
    const roll = d20Of(message);
    if (!roll) throw new Error('the card has no d20 roll');
    const extra = await new Roll(dieFormula(p.size)).evaluate();
    const { OperatorTerm } = foundry.dice.terms;
    roll.terms.push(new OperatorTerm({ operator: '+' }), ...extra.terms);
    roll.resetFormula();
    roll._total = roll._evaluateTotal();
    await message.update({
      rolls: message.rolls,
      [`flags.${MODULE_ID}.commandDie.${p.id}`]: { size: p.size, rolled: extra.total },
      [`flags.${MODULE_ID}.notes.commandDie-${p.id}`]: { key: 'SARGAS_CA.CommandDie.Note', params: { label: p.label, die: `d${p.size}`, rolled: extra.total }, icon: 'fa-solid fa-dice-d6' },
    });
    return { total: roll.total, rolled: extra.total };
  },
});

/**
 * Adds a die to a test card.
 * @param {any} message @param {number} size @param {string} id @param {string} label
 * @returns {Promise<{ total: number, rolled: number }>}
 */
async function addToCard(message, size, id, label) {
  const result = await relayRun('addCommandDie', { messageUuid: message.uuid, size, id, label });
  if (!result.ok) throw new Error(result.error ?? 'could not add the command die');
  return result.result;
}

/* --- Buttons on the card --- */

/**
 * What the viewer may press on a test card made by `roller`.
 * @param {any} message @param {any} roller @param {any} d20
 * @returns {Array<{ id: string, label: string, icon: string, run: () => Promise<unknown> }>}
 */
function actionsFor(message, roller, d20) {
  /** @type {Array<{ id: string, label: string, icon: string, run: () => Promise<unknown> }>} */
  const actions = [];
  const used = message.getFlag(MODULE_ID, 'commandDie') ?? {};
  const dice = heldDice(roller);
  for (const die of dice) {
    const key = dieKey(die.leaderUuid);
    if (key in used || !dieAppliesToCard(message.timestamp, die.at)) continue;
    const leader = fromUuidSync(die.leaderUuid, { strict: false });
    const name = leader?.name ?? '';
    const label = t('SARGAS_CA.CommandDie.Label', { name });
    actions.push({
      id: key,
      label: t('SARGAS_CA.CommandDie.Add', { die: `d${die.size}`, name }),
      icon: 'fa-solid fa-dice-d6',
      run: async () => {
        await addToCard(message, die.size, key, label);
        await clearMarker(roller, COMMAND_DIE_MARKER, { uuid: die.leaderUuid });
      },
    });
    // Cutthroat Tactics: on a card that has a plot die, the ally may say they raised the stakes instead.
    if (leader && plotRolls(message).length && hasTalent(leader, 'talent.cutthroat-tactics')) {
      actions.push({
        id: `${key}-stakes`,
        label: t('SARGAS_CA.CommandDie.Stakes', { name }),
        icon: 'fa-solid fa-dice',
        run: async () => {
          const complication = plotRolls(message).some(({ term }) => faceKind(Number(currentFace(term))) === 'complication');
          await relayRun('setFlag', { uuid: message.uuid, scope: MODULE_ID, key: `commandDie.${key}`, value: { declined: true } });
          await clearMarker(roller, COMMAND_DIE_MARKER, { uuid: die.leaderUuid });
          Hooks.callAll(MODULE_HOOKS.commandDieDeclined, { actor: leader, ally: roller, message, complication });
        },
      });
    }
  }

  const skillId = d20?.data?.skill?.id ?? d20?.options?.data?.skill?.id ?? null;
  const own = 'own';
  if (!(own in used) && ownDieAllowed(skillId, commandTalents(roller))) {
    const size = commandDieSize(roller);
    actions.push({
      id: own,
      label: t('SARGAS_CA.CommandDie.Own', { die: `d${size}`, cost: OWN_DIE_COST }),
      icon: 'fa-solid fa-dice-d6',
      run: async () => {
        if (!(await spendFocus(roller, OWN_DIE_COST))) throw new Error(t('SARGAS_CA.CommandDie.NoFocus', { name: roller.name, cost: OWN_DIE_COST }));
        try {
          await addToCard(message, size, own, t('SARGAS_CA.CommandDie.OwnLabel', { name: roller.name }));
        } catch (err) {
          await refundFocus(roller, OWN_DIE_COST);
          throw err;
        }
      },
    });
  }
  return actions;
}

/**
 * @param {any} message
 * @param {HTMLElement} html
 */
function onRender(message, html) {
  try {
    const roller = message?.speakerActor ?? message?.actorSource ?? null;
    if (!roller?.isOwner) return;
    const d20 = d20Of(message);
    const facts = { type: message.getFlag?.(SYSTEM_ID, 'message.type') ?? null, d20Total: typeof d20?.total === 'number' ? d20.total : null };
    if (!isTestCard(facts)) return;
    const actions = actionsFor(message, roller, d20);
    if (!actions.length) return;
    const target = html.querySelector('.message-content') ?? html;
    if (target.querySelector('.sargas-ca-command-actions')) return;
    const row = document.createElement('div');
    row.className = 'sargas-ca-command-actions';
    for (const action of actions) {
      const button = document.createElement('button');
      button.type = 'button';
      const icon = document.createElement('i');
      icon.className = action.icon;
      button.append(icon, ' ', action.label);
      button.addEventListener('click', (event) => {
        event.preventDefault();
        event.stopPropagation();
        for (const other of row.querySelectorAll('button')) other.disabled = true;
        void action.run().catch((/** @type {any} */ err) => {
          error('A command die button failed', err);
          ui.notifications.error(err?.message || t('SARGAS_CA.CommandDie.Failed'));
          void message.render?.();
        });
      });
      row.append(button);
    }
    target.append(row);
  } catch (err) {
    error('Could not add the command die buttons to a roll card', err);
  }
}

/** Draws the buttons when a chat message renders. Call once from the `init` hook. */
export function initCommandDie() {
  Hooks.on('renderChatMessageHTML', onRender);
}

/** Exposed for tests only. */
export const _testing = { actionsFor, onRender };
