// @ts-check
/**
 * "Prompt, then apply": the default automation mode. A whispered chat card asks the owning player (or the GM)
 * before anything changes. State lives in message flags, so it survives a reload.
 *
 *   prompt({ actor, featureId, title, summary, apply, undo })
 *
 * Mode `auto` runs `apply` straight away and posts a short card with Undo; `off` does nothing.
 *
 * About the functions: `apply` and `undo` given as functions live in memory on the client that created the card.
 * That is enough when the person who clicks is on the same client. For a card another user may click (a prompt
 * created on the GM client for a player), register a named handler once with `registerPromptHandler` and pass
 * `handler` plus JSON `data`; every client has the handler, so any allowed user can run it.
 * Preferred pattern: for any prompt created outside the clicker's client (everything raised from the timing hooks,
 * which fire only on the active GM client), use a registered handler plus JSON `data`. A closure is a convenience:
 * when another user clicks, the action is forwarded to the creating client, which must still be online with the
 * page not reloaded; otherwise the card ends as failed.
 * `apply` may return JSON data; it is stored on the card and handed to `undo` as `undoData`.
 */
import { FLAGS, MODES, MODULE_ID } from '../constants.js';
import { getMode, promptsToGM } from './modes.js';
import { registerOperation, run as relayRun } from './relay.js';
import { canAct, isJsonSafe, nextStatus, resolveRecipient, viewOf } from '../rules/prompt-state.js';
import { isUuid } from '../rules/relay-validate.js';
import { error, warn } from './log.js';

const TEMPLATE = `modules/${MODULE_ID}/templates/prompt-card.hbs`;

/**
 * @typedef {Object} PromptContext What `apply`, `undo` and handlers receive.
 * @property {any} actor
 * @property {any} data The JSON `data` given to `prompt`.
 * @property {any} undoData What `apply` returned (only in `undo`).
 * @property {any} message The chat message.
 * @property {any} state The card state (the stored flag).
 * @property {any} user The user who clicked.
 *
 * @typedef {(ctx: PromptContext) => unknown | Promise<unknown>} PromptRunner
 * @typedef {{ apply: PromptRunner, undo?: PromptRunner }} PromptHandler
 *
 * @typedef {Object} PromptOptions
 * @property {any} actor The actor the change concerns.
 * @property {string} featureId Feature id; its mode decides whether to ask, apply or do nothing.
 * @property {string} title Card title (already localised).
 * @property {string} [summary] One short sentence about what will change (already localised).
 * @property {PromptRunner} [apply] Runs on Apply. Same-client use only.
 * @property {PromptRunner} [undo] Offers Undo after Apply. Same-client use only.
 * @property {string} [handler] Name of a handler from `registerPromptHandler`, usable from any client.
 * @property {unknown} [data] JSON data for the handler.
 * @property {import('../rules/modes.js').Mode} [mode] Override the feature's mode (mostly for tests).
 * @property {string | null} [preferUserId] Preferred recipient among several online owners.
 */

/** Functions kept in memory for cards this client created. @type {Map<string, { apply?: PromptRunner, undo?: PromptRunner }>} */
const pending = new Map();

/** Named handlers, registered at startup on every client. @type {Map<string, PromptHandler>} */
const handlers = new Map();

/**
 * @param {string} name
 * @param {PromptHandler} handler
 */
export function registerPromptHandler(name, handler) {
  if (handlers.has(name)) throw new Error(`Prompt handler "${name}" is already registered`);
  handlers.set(name, handler);
}

/** @param {any} state @param {'apply' | 'undo'} which @returns {PromptRunner | null} */
function runnerFor(state, which) {
  const local = pending.get(state.id)?.[which];
  if (local) return local;
  const named = state.handler ? handlers.get(state.handler) : null;
  return named?.[which] ?? null;
}

/* --- The GM-side claim: first click wins --- */

registerOperation('claimPrompt', {
  validate: (p) => {
    if (!isUuid(p?.messageUuid)) return 'messageUuid is required';
    if (!['apply', 'skip', 'undo'].includes(p.action)) return 'unknown action';
    if (typeof p.by !== 'string') return 'by is required';
    return null;
  },
  async canRunLocally(p) {
    const message = await fromUuid(p.messageUuid);
    return !!message?.canUserModify(game.user, 'update');
  },
  async run(p) {
    const message = await fromUuid(p.messageUuid);
    const state = message?.getFlag(MODULE_ID, FLAGS.prompt);
    if (!state) throw new Error('not a prompt card');
    const by = game.users.get(p.by);
    if (!canAct({ userId: p.by, recipientId: state.recipientId, isGM: !!by?.isGM })) return { claimed: false, reason: 'not-allowed', status: state.status };
    const next = nextStatus(state.status, p.action, !!state.hasUndo);
    if (!next) return { claimed: false, reason: 'wrong-state', status: state.status };
    const who = { apply: 'appliedBy', skip: 'skippedBy', undo: 'undoneBy' }[/** @type {'apply' | 'skip' | 'undo'} */ (p.action)];
    await message.setFlag(MODULE_ID, FLAGS.prompt, { status: next, [who]: p.by, decidedAt: Date.now(), error: null });
    return { claimed: true, status: next };
  },
});

/* --- Creating cards --- */

/**
 * @param {any} actor
 * @param {string | null | undefined} preferUserId
 */
function recipientFor(actor, preferUserId) {
  const users = Array.from(game.users);
  const gmIds = users.filter((u) => u.isGM && u.active).map((u) => u.id);
  const ownerIds = users.filter((u) => !u.isGM && u.active && actor?.testUserPermission?.(u, 'OWNER')).map((u) => u.id);
  return resolveRecipient({
    ownerIds,
    onlineIds: users.filter((u) => u.active).map((u) => u.id),
    gmIds,
    activeGmId: game.users.activeGM?.id ?? null,
    sendAllToGM: promptsToGM(),
    preferUserId: preferUserId ?? game.user.id,
  });
}

/**
 * Posts a prompt card (or, in auto mode, applies and posts a summary).
 * @param {PromptOptions} options
 * @returns {Promise<{ status: 'pending' | 'applied' | 'failed' | 'off' | 'no-recipient', messageId?: string }>}
 */
export async function prompt(options) {
  const { actor, featureId, title, summary = '', apply, undo, handler, data } = options;
  const mode = options.mode ?? getMode(featureId);
  if (mode === MODES.OFF) return { status: 'off' };
  if (!apply && !(handler && handlers.get(handler)?.apply)) throw new Error(`prompt(${featureId}): give an apply function or a registered handler`);
  if (data !== undefined && !isJsonSafe(data)) throw new Error(`prompt(${featureId}): data must be JSON`);

  const recipientId = recipientFor(actor, options.preferUserId);
  if (!recipientId) {
    ui.notifications.warn('SARGAS_CA.Prompt.NoRecipient', { localize: true });
    return { status: 'no-recipient' };
  }

  const id = foundry.utils.randomID();
  pending.set(id, { apply, undo });
  const hasUndo = !!(undo || (handler && handlers.get(handler)?.undo));
  /** @type {Record<string, unknown>} */
  const state = {
    id,
    featureId,
    actorUuid: actor?.uuid ?? null,
    actorName: actor?.name ?? '',
    title,
    summary,
    status: 'pending',
    recipientId,
    originUserId: game.user.id,
    hasUndo,
    handler: handler ?? null,
    data: data ?? null,
    auto: false,
  };

  if (mode === MODES.AUTO) {
    state.auto = true;
    try {
      const runner = /** @type {PromptRunner} */ (runnerFor(state, 'apply'));
      const out = await runner({ actor, data: state.data, undoData: undefined, message: null, state, user: game.user });
      state.status = 'applied';
      state.appliedBy = game.user.id;
      if (hasUndo && out !== undefined && isJsonSafe(out)) state.undoData = out;
    } catch (err) {
      error(`Feature "${featureId}" auto apply failed`, err);
      state.status = 'failed';
      state.error = err instanceof Error ? err.message : String(err);
    }
  }

  const message = await ChatMessage.create({
    content: '<span class="sargas-ca-card-placeholder"></span>',
    speaker: ChatMessage.getSpeaker({ actor }),
    whisper: [recipientId],
    flags: { [MODULE_ID]: { [FLAGS.prompt]: state } },
  });
  // An auto card without undo, or a failed one, never needs its closures again.
  if (mode === MODES.AUTO && (!hasUndo || state.status === 'failed')) pending.delete(id);
  return { status: /** @type {'pending' | 'applied' | 'failed'} */ (state.status), messageId: message?.id };
}

/* --- Clicking buttons --- */

const RUN_QUERY = `${MODULE_ID}.runPrompt`;
const RUN_TIMEOUT = 20000;

/** Number of cards whose closures this client still holds (for tests). */
export function pendingCount() {
  return pending.size;
}

/**
 * @param {any} message
 * @param {string} key
 * @param {unknown} value
 */
const setCardFlag = (message, key, value) => relayRun('setFlag', { uuid: message.uuid, scope: MODULE_ID, key: `${FLAGS.prompt}.${key}`, value });

/**
 * Runs an already claimed action and records the outcome on the card. Returns the outcome.
 * @param {any} message
 * @param {any} state
 * @param {'apply' | 'undo'} action
 * @param {PromptRunner} runner
 * @param {any} user
 * @returns {Promise<{ ok: boolean, error?: string }>}
 */
async function execute(message, state, action, runner, user) {
  try {
    const actor = state.actorUuid ? await fromUuid(state.actorUuid) : null;
    const out = await runner({ actor, data: state.data, undoData: state.undoData, message, state, user });
    if (action === 'apply' && state.hasUndo && out !== undefined && isJsonSafe(out)) await setCardFlag(message, 'undoData', out);
    // The closures are no longer needed once the card cannot change any more.
    if (action === 'undo' || !state.hasUndo) pending.delete(state.id);
    return { ok: true };
  } catch (err) {
    error(`Prompt action "${action}" for "${state.featureId}" failed`, err);
    const message_ = err instanceof Error ? err.message : String(err);
    // A failed Undo leaves the change in place, so the card goes back to applied; a failed Apply is final.
    await setCardFlag(message, 'status', action === 'undo' ? 'applied' : 'failed');
    await setCardFlag(message, 'error', message_);
    if (action === 'apply') pending.delete(state.id);
    return { ok: false, error: message_ };
  }
}

/**
 * Query handler on the origin client: run the closure of a card this client created, on behalf of another user.
 * @param {{ messageUuid?: string, action?: 'apply' | 'undo', by?: string }} data
 * @returns {Promise<{ ok: boolean, error?: string }>}
 */
export async function handleRunPrompt(data) {
  const message = data?.messageUuid ? await fromUuid(data.messageUuid) : null;
  const state = message?.getFlag(MODULE_ID, FLAGS.prompt);
  if (!state || state.originUserId !== game.user.id || (data.action !== 'apply' && data.action !== 'undo')) return { ok: false, error: 'not-found' };
  const runner = runnerFor(state, data.action);
  if (!runner) return { ok: false, error: 'runner-gone' };
  return execute(message, state, data.action, runner, game.users.get(data.by ?? '') ?? game.user);
}

/**
 * @param {any} message
 * @param {'apply' | 'skip' | 'undo'} action
 */
async function onAction(message, action) {
  const state = message.getFlag(MODULE_ID, FLAGS.prompt);
  if (!state) return;
  if (!canAct({ userId: game.user.id, recipientId: state.recipientId, isGM: game.user.isGM })) return;

  const claim = () => relayRun('claimPrompt', { messageUuid: message.uuid, action, by: game.user.id });

  if (action === 'skip') {
    const result = await claim();
    if (result.ok && result.result?.claimed) pending.delete(state.id);
    return;
  }

  const runner = runnerFor(state, action);
  if (runner) {
    const result = await claim();
    if (!result.ok || !result.result?.claimed) return;
    await execute(message, state, action, runner, game.user);
    return;
  }

  // No closure or handler here: the card may have been created on another client that still holds its closure.
  const origin = game.users.get(state.originUserId);
  if (!origin?.active || origin.id === game.user.id) {
    ui.notifications.warn('SARGAS_CA.Prompt.CannotRunHere', { localize: true });
    // Nothing can ever run this card, so a pending Apply ends as failed; an applied card stays applied.
    if (action === 'apply') {
      await setCardFlag(message, 'status', 'failed');
      await setCardFlag(message, 'error', game.i18n.localize('SARGAS_CA.Prompt.OriginGone'));
    }
    return;
  }
  const claimed = await claim();
  if (!claimed.ok || !claimed.result?.claimed) return;
  /** @type {{ ok: boolean, error?: string }} */
  let reply;
  try {
    reply = await origin.query(RUN_QUERY, { messageUuid: message.uuid, action, by: game.user.id }, { timeout: RUN_TIMEOUT });
  } catch {
    reply = { ok: false, error: 'runner-gone' };
  }
  if (!reply?.ok && (reply?.error === 'runner-gone' || reply?.error === 'not-found' || reply?.error === undefined)) {
    // The origin could not run it (reloaded, closed, or timed out); execute() did not record anything.
    ui.notifications.warn('SARGAS_CA.Prompt.CannotRunHere', { localize: true });
    await setCardFlag(message, 'status', action === 'undo' ? 'applied' : 'failed');
    await setCardFlag(message, 'error', game.i18n.localize('SARGAS_CA.Prompt.OriginGone'));
  } else if (!reply.ok) {
    ui.notifications.error('SARGAS_CA.Prompt.ActionFailed', { localize: true });
  }
}

/**
 * Drops the closures of a card that was skipped or failed. Any client that draws the card does this, so the creating
 * client is cleaned up even when somebody else pressed the button.
 * @param {any} state
 */
function settleCard(state) {
  // Only states that mean nothing will run here any more, whoever claimed the card. Applied and undone are
  // NOT final here: the claim sets them before the origin has run the closure; execute() cleans up after it ran.
  if (state.status === 'skipped' || state.status === 'failed') pending.delete(state.id);
}

/** @param {string} userId */
const userName = (userId) => game.users.get(userId)?.name ?? userId;

/**
 * Draws the card into a chat message's HTML.
 * @param {any} message
 * @param {HTMLElement} html
 */
async function renderCard(message, html) {
  const state = message.getFlag(MODULE_ID, FLAGS.prompt);
  settleCard(state);
  const container = /** @type {HTMLElement} */ (html.querySelector('.message-content') ?? html);
  const view = viewOf(state, { userId: game.user.id, isGM: game.user.isGM });
  const i18n = game.i18n;

  /** @type {string} */
  let statusText = '';
  if (state.status === 'applied') statusText = state.auto ? i18n.localize('SARGAS_CA.Prompt.AppliedAuto') : i18n.format('SARGAS_CA.Prompt.AppliedBy', { name: userName(state.appliedBy) });
  else if (state.status === 'skipped') statusText = i18n.format('SARGAS_CA.Prompt.SkippedBy', { name: userName(state.skippedBy) });
  else if (state.status === 'undone') statusText = i18n.format('SARGAS_CA.Prompt.UndoneBy', { name: userName(state.undoneBy) });
  else if (state.status === 'failed') statusText = i18n.format('SARGAS_CA.Prompt.Failed', { error: state.error ?? '' });
  else if (view.showWaiting) statusText = i18n.format('SARGAS_CA.Prompt.WaitingFor', { name: userName(state.recipientId) });

  const markup = await foundry.applications.handlebars.renderTemplate(TEMPLATE, {
    title: state.title,
    summary: state.summary,
    status: state.status,
    statusText,
    showButtons: view.showButtons,
    showUndo: view.showUndo,
  });
  container.innerHTML = markup;

  container.querySelector('.sargas-ca-card')?.addEventListener('click', (event) => {
    const button = /** @type {HTMLElement | null} */ ((/** @type {HTMLElement} */ (event.target)).closest('[data-sargas-action]'));
    if (!button) return;
    event.preventDefault();
    // Stop a double click from sending two requests; the claim on the GM side would refuse the second anyway.
    for (const other of container.querySelectorAll('button')) other.disabled = true;
    void onAction(message, /** @type {'apply' | 'skip' | 'undo'} */ (button.dataset.sargasAction));
  });
}

/** Draws prompt cards whenever a chat message renders. Call once from the `init` hook. */
export function initPrompt() {
  CONFIG.queries[RUN_QUERY] = handleRunPrompt;
  Hooks.on('renderChatMessageHTML', (/** @type {any} */ message, /** @type {HTMLElement} */ html) => {
    if (!message.getFlag(MODULE_ID, FLAGS.prompt)) return;
    renderCard(message, html).catch((err) => warn('Could not draw a prompt card', err));
  });
}

/** Exposed for tests only. */
export const _testing = { onAction, pending, settleCard };
