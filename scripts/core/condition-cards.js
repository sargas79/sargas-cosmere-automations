// @ts-check
/**
 * Condition cards: a whispered chat card with a notice and, optionally, buttons the player chooses from ("Stand up",
 * "Regain consciousness"). Unlike prompt cards (core/prompt.js) they are not tied to a feature's Auto/Prompt mode: the
 * button is the choice. State lives in `flags.sargas-cosmere-automations.conditionCard`, so it survives a reload.
 *
 *   registerCardAction('condition.prone.standUp', async ({ actor }) => { ... });
 *   postCard({ actor, title, summary, buttons: [{ action: 'condition.prone.standUp', label: 'Stand up' }] });
 */
import { MODULE_ID } from '../constants.js';
import { run as relayRun } from './relay.js';
import { cardRecipients, showsButtons } from '../rules/condition-card.js';
import { isJsonSafe } from '../rules/prompt-state.js';
import { error, warn } from './log.js';

const FLAG = 'conditionCard';

/** @typedef {(ctx: { actor: any, data: any, user: any, message: any }) => unknown | Promise<unknown>} CardAction */

/** @type {Map<string, CardAction>} */
const actions = new Map();

/**
 * @param {string} name
 * @param {CardAction} action
 */
export function registerCardAction(name, action) {
  if (actions.has(name)) throw new Error(`Card action "${name}" is already registered`);
  actions.set(name, action);
}

/**
 * Posts a card to the actor's online owners and the GMs.
 * @param {{ actor: any, title: string, summary?: string, buttons?: Array<{ action: string, label: string }>, data?: unknown }} options
 */
export async function postCard({ actor, title, summary = '', buttons = [], data = null }) {
  if (data !== null && !isJsonSafe(data)) throw new Error('postCard: data must be JSON');
  const users = Array.from(game.users);
  const whisper = cardRecipients({
    ownerIds: users.filter((u) => !u.isGM && actor?.testUserPermission?.(u, 'OWNER')).map((u) => u.id),
    gmIds: users.filter((u) => u.isGM).map((u) => u.id),
    onlineIds: users.filter((u) => u.active).map((u) => u.id),
  });
  if (!whisper.length) return null;
  return ChatMessage.create({
    content: '<span class="sargas-ca-card-placeholder"></span>',
    speaker: ChatMessage.getSpeaker({ actor }),
    whisper,
    flags: { [MODULE_ID]: { [FLAG]: { actorUuid: actor.uuid, title, summary, buttons, data, status: buttons.length ? 'open' : 'notice' } } },
  });
}

/** @param {any} message @param {string} key @param {unknown} value */
const setState = (message, key, value) => relayRun('setFlag', { uuid: message.uuid, scope: MODULE_ID, key: `${FLAG}.${key}`, value });

/** @param {any} message @param {string} actionName */
async function onClick(message, actionName) {
  const state = message.getFlag(MODULE_ID, FLAG);
  const action = actions.get(actionName);
  if (!state || state.status !== 'open' || !action) return;
  const actor = await fromUuid(state.actorUuid);
  if (!actor || !(game.user.isGM || actor.testUserPermission(game.user, 'OWNER'))) return;
  // Mark the card first, so a second click (or another owner) cannot run it again.
  await setState(message, 'status', 'done');
  await setState(message, 'doneBy', game.user.id);
  try {
    await action({ actor, data: state.data, user: game.user, message });
  } catch (err) {
    error(`Card action "${actionName}" failed`, err);
    ui.notifications.error('SARGAS_CA.Cards.Failed', { localize: true });
    await setState(message, 'status', 'open');
  }
}

/** @param {any} message @param {HTMLElement} html */
function renderCard(message, html) {
  const state = message.getFlag(MODULE_ID, FLAG);
  if (!state) return;
  const container = html.querySelector('.message-content') ?? html;
  const actor = fromUuidSync(state.actorUuid);
  const viewer = { isGM: game.user.isGM, isOwner: !!actor?.testUserPermission?.(game.user, 'OWNER') };

  const card = document.createElement('div');
  card.className = 'sargas-ca-card';
  card.dataset.status = state.status;
  const title = document.createElement('header');
  title.className = 'sargas-ca-card-title';
  title.textContent = state.title;
  card.append(title);
  if (state.summary) {
    const summary = document.createElement('p');
    summary.className = 'sargas-ca-card-summary';
    summary.textContent = state.summary;
    card.append(summary);
  }
  if (showsButtons(state, viewer)) {
    const row = document.createElement('div');
    row.className = 'sargas-ca-card-buttons';
    for (const spec of state.buttons) {
      const button = document.createElement('button');
      button.type = 'button';
      button.textContent = spec.label;
      button.addEventListener('click', (event) => {
        event.preventDefault();
        for (const other of row.querySelectorAll('button')) other.disabled = true;
        onClick(message, spec.action).catch((err) => warn('Could not run a card action', err));
      });
      row.append(button);
    }
    card.append(row);
  } else if (state.status === 'done') {
    const done = document.createElement('p');
    done.className = 'sargas-ca-card-status';
    done.textContent = game.i18n.format('SARGAS_CA.Cards.DoneBy', { name: game.users.get(state.doneBy)?.name ?? '' });
    card.append(done);
  }
  container.replaceChildren(card);
}

/** Draws condition cards. Call once from the `init` hook. */
export function initConditionCards() {
  Hooks.on('renderChatMessageHTML', (/** @type {any} */ message, /** @type {HTMLElement} */ html) => {
    try {
      renderCard(message, html);
    } catch (err) {
      error('Could not draw a condition card', err);
    }
  });
}

/** Exposed for tests only. */
export const _testing = { actions };
