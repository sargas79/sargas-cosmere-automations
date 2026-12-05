// @ts-check
/**
 * Ally-test triggers: talents that react to a test another character just rolled (Sound Advice now, Contingency later).
 *
 * Every time a d20 chat card is drawn, each character the viewing user may act for (their own character and the tokens they
 * control, the roller excepted) that is an ally of the roller gets the module hook `allyTest` with the card. A feature
 * registers `hooks.allyTest(ctx)` and calls `ctx.addButton({ id, label, icon, run })`; the button appears on the card for that
 * user only, is used once per card and helper, and `run` does whatever the talent does.
 *
 * `ctx.outcome` is `failure`, `success` or `unknown`: the system has no difficulty, so only a test against targets can be
 * judged (rules/determined.js). Features that help after a failure should offer on anything but `success` and let the player
 * decide. `ctx.complications` counts the complications rolled, for features that react to those.
 */
import { MODULE_HOOKS, MODULE_ID, SYSTEM_ID } from '../constants.js';
import { buttonKey, cardOutcome, isTestCard, isUsed, USED_FLAG } from '../rules/ally-tests.js';
import { isAlly } from './allies.js';
import { run as relayRun } from './relay.js';
import { error } from './log.js';

/** @param {any} message */
const d20Of = (message) => Array.from(message?.rolls ?? []).find((/** @type {any} */ roll) => roll?.terms?.[0]?.faces === 20);

/** The characters the viewing user may act for: their own character and the tokens they control. @returns {any[]} */
export function viewerActors() {
  /** @type {Set<any>} */
  const actors = new Set();
  const add = (/** @type {any} */ actor) => {
    if (actor?.isOwner) actors.add(actor);
  };
  add(game.user?.character);
  for (const token of canvas?.tokens?.controlled ?? []) add(token.actor);
  return [...actors];
}

/**
 * @param {any} message
 * @param {HTMLElement} html
 */
function onRender(message, html) {
  try {
    const d20 = /** @type {any} */ (d20Of(message));
    const facts = { type: message?.getFlag?.(SYSTEM_ID, 'message.type') ?? null, d20Total: typeof d20?.total === 'number' ? d20.total : null };
    if (!isTestCard(facts)) return;
    const roller = message.speakerActor ?? message.actorSource ?? null;
    if (!roller) return;
    const helpers = viewerActors().filter((actor) => actor.uuid !== roller.uuid && isAlly(actor, roller));
    if (!helpers.length) return;

    const used = message.getFlag(MODULE_ID, USED_FLAG);
    const outcome = cardOutcome({ total: /** @type {number} */ (facts.d20Total), targets: message.getFlag(SYSTEM_ID, 'message.targets') });
    const skillTest = d20.data?.skill ?? d20.options?.data?.skill ?? {};
    /** @type {Array<{ helper: any, key: string, spec: any }>} */
    const buttons = [];
    for (const helper of helpers) {
      /** @param {{ id: string, label: string, icon?: string, run: () => unknown }} spec */
      const addButton = (spec) => {
        const key = buttonKey(helper.uuid, spec.id);
        if (!isUsed(used, key)) buttons.push({ helper, key, spec });
      };
      Hooks.callAll(MODULE_HOOKS.allyTest, {
        actor: helper,
        roller,
        message,
        outcome,
        total: facts.d20Total,
        complications: Number(d20.complicationsCount ?? 0),
        skillId: skillTest.id ?? null,
        attributeId: skillTest.attribute ?? null,
        isAttack: !!message.damageRolls?.length,
        addButton,
      });
    }
    if (!buttons.length) return;

    const target = html.querySelector('.message-content') ?? html;
    if (target.querySelector('.sargas-ca-ally-actions')) return;
    const row = document.createElement('div');
    row.className = 'sargas-ca-ally-actions';
    for (const { helper, key, spec } of buttons) {
      const button = document.createElement('button');
      button.type = 'button';
      if (spec.icon) {
        const icon = document.createElement('i');
        icon.className = spec.icon;
        button.append(icon, ' ');
      }
      button.append(helpers.length > 1 ? `${spec.label} (${helper.name})` : spec.label);
      button.addEventListener('click', (event) => {
        event.preventDefault();
        event.stopPropagation();
        button.disabled = true;
        void use(message, key, spec, button);
      });
      row.append(button);
    }
    target.append(row);
  } catch (err) {
    error('Could not add ally buttons to a roll card', err);
  }
}

/**
 * Marks the button used, then runs it; a failure gives the button back.
 * @param {any} message @param {string} key @param {{ run: () => unknown }} spec @param {HTMLButtonElement} button
 */
async function use(message, key, spec, button) {
  const mark = (/** @type {true | null} */ value) => relayRun('setFlag', { uuid: message.uuid, scope: MODULE_ID, key: `${USED_FLAG}.${key}`, value });
  try {
    await mark(true);
    await spec.run();
  } catch (err) {
    error('An ally button failed', err);
    ui.notifications.error('SARGAS_CA.AllyTests.Failed', { localize: true });
    await mark(null).catch(() => {});
    button.disabled = false;
  }
}

/** Draws the buttons when a chat message renders. Call once from the `init` hook. */
export function initAllyTests() {
  Hooks.on('renderChatMessageHTML', onRender);
}

/** Exposed for tests only. */
export const _testing = { onRender, d20Of };
