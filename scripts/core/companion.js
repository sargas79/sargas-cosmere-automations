// @ts-check
/**
 * Companion link: ties a companion actor (the Hunter's animal companion, later perhaps a squire or a pet) to its owner.
 *
 *   await setCompanion(hunter, wolf)
 *   getCompanion(hunter)                 // the wolf, or null
 *   ownersOf(wolf)                       // [hunter]
 *   companionWithin(hunter, 10)          // are the two tokens within 10 feet of each other (center to center)?
 *
 * The link is the owner's actor flag `flags.sargas-cosmere-automations.companion` (the companion's uuid), written through the
 * relay. A header button on the character sheet of characters with a companion talent links the targeted token's actor or
 * removes the link. Whatever depends on the distance between the two tokens (a managed effect, for example) is kept current:
 * when a token moves, the link changes, or the owner's items change, the effects of the actors involved are reconciled.
 */
import { MODULE_ID } from '../constants.js';
import { matchFor } from '../data/handbook-ids.js';
import { COMPANION_FLAG, canLink, isNear, linkedUuid } from '../rules/companion.js';
import { allActors } from './effects.js';
import { isActiveGM } from './env.js';
import { sceneActors } from './allies.js';
import { actorHasMatch } from './match.js';
import { distanceBetween } from './plot-die.js';
import { run as relayRun } from './relay.js';
import { scheduleReconcile } from './status-sync.js';
import { askChoice } from './dialogs.js';
import { error } from './log.js';

/** Talents whose owners get the companion button on their sheet. */
const BUTTON_TALENTS = [matchFor('talent.animal-bond')];

/** The uuid an owner is linked to. @param {any} owner */
const linkOf = (owner) => linkedUuid(owner?.getFlag?.(MODULE_ID, COMPANION_FLAG));

/**
 * The companion linked to an owner, or null.
 * @param {any} owner
 * @returns {any | null}
 */
export function getCompanion(owner) {
  const uuid = linkOf(owner);
  return uuid ? (fromUuidSync(uuid, { strict: false }) ?? null) : null;
}

/**
 * Links a companion to its owner (replacing a previous link).
 * @param {any} owner
 * @param {any} companion
 * @returns {Promise<boolean>}
 */
export async function setCompanion(owner, companion) {
  if (!canLink(owner, companion)) return false;
  return (await relayRun('setFlag', { uuid: owner.uuid, scope: MODULE_ID, key: COMPANION_FLAG, value: companion.uuid })).ok;
}

/** Removes the owner's link. @param {any} owner @returns {Promise<boolean>} */
export async function clearCompanion(owner) {
  if (!owner?.uuid) return false;
  return (await relayRun('setFlag', { uuid: owner.uuid, scope: MODULE_ID, key: COMPANION_FLAG, value: null })).ok;
}

/**
 * The owners a companion is linked to (normally one).
 * @param {any} companion
 * @returns {any[]}
 */
export function ownersOf(companion) {
  if (!companion?.uuid) return [];
  return allActors().filter((actor) => actor.uuid !== companion.uuid && linkOf(actor) === companion.uuid);
}

/** Is this actor the companion of that owner? @param {any} companion @param {any} owner */
export const isCompanionOf = (companion, owner) => !!companion?.uuid && linkOf(owner) === companion.uuid;

/**
 * Feet between an owner's token and its companion's, or null when either has no token on the scene.
 * @param {any} owner
 * @returns {number | null}
 */
export function companionDistance(owner) {
  const companion = getCompanion(owner);
  return companion ? distanceBetween(owner, companion) : null;
}

/**
 * Is the owner's companion within a reach (feet) of the owner?
 * @param {any} owner
 * @param {number} reach
 */
export const companionWithin = (owner, reach) => isNear(companionDistance(owner), reach);

/**
 * Is the owner's companion within a reach of another actor (an ally the companion guards, for instance)?
 * @param {any} owner
 * @param {any} other
 * @param {number} reach
 */
export function companionNear(owner, other, reach) {
  const companion = getCompanion(owner);
  return !!companion && isNear(distanceBetween(companion, other), reach);
}

/* --- Sheet button --- */

const t = (/** @type {string} */ key, /** @type {Record<string, string | number>} */ data) => (data ? game.i18n.format(key, data) : game.i18n.localize(key));

/** The actor of the token the user has targeted, once. @returns {any | null} */
function targetedActor() {
  for (const token of game.user?.targets ?? []) {
    const actor = /** @type {any} */ (token).actor;
    if (actor?.uuid) return actor;
  }
  return null;
}

/**
 * Asks whether to link the targeted token's actor as the companion or to end the link.
 * @param {any} owner
 */
export async function askCompanion(owner) {
  const current = getCompanion(owner);
  const target = targetedActor();
  /** @type {Array<{ value: string, label: string }>} */
  const options = [];
  if (target && canLink(owner, target)) options.push({ value: 'link', label: t('SARGAS_CA.Companion.LinkTarget', { name: target.name }) });
  if (current) options.push({ value: 'clear', label: t('SARGAS_CA.Companion.Clear', { name: current.name }) });
  if (!options.length) {
    ui.notifications.info(t('SARGAS_CA.Companion.NeedTarget'));
    return;
  }
  const choice = await askChoice({
    title: t('SARGAS_CA.Companion.Title', { name: owner.name }),
    label: current ? t('SARGAS_CA.Companion.Current', { name: current.name }) : t('SARGAS_CA.Companion.None'),
    options,
  });
  if (choice === 'link' && target) await setCompanion(owner, target);
  else if (choice === 'clear') await clearCompanion(owner);
}

/**
 * @param {any} app
 * @param {HTMLElement} element
 */
function onRenderSheet(app, element) {
  try {
    const actor = app?.document;
    if (actor?.documentName !== 'Actor' || !actor.isOwner || !BUTTON_TALENTS.some((match) => actorHasMatch(actor, match) && !!actor.items?.size)) return;
    const header = element.querySelector('.window-header');
    if (!header || header.querySelector('.sargas-ca-companion')) return;
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'header-control icon fa-solid fa-paw sargas-ca-companion';
    button.dataset.tooltip = t('SARGAS_CA.Companion.Button');
    button.setAttribute('aria-label', t('SARGAS_CA.Companion.Button'));
    button.addEventListener('click', (event) => {
      event.preventDefault();
      askCompanion(actor).catch((err) => error('Could not link the companion', err));
    });
    header.querySelector('[data-action="close"]')?.before(button) ?? header.append(button);
  } catch (err) {
    error('Could not add the companion button to a sheet', err);
  }
}

/* --- Keeping distance-based effects current --- */

/** Do any of these actors have a companion? @param {any[]} actors */
const anyLinked = (actors) => actors.some((actor) => linkOf(actor) !== null);

/** Reconciles the effects of the scene's actors, when any of them has a companion (distances may have changed). */
export function refreshScene() {
  if (!isActiveGM()) return;
  const actors = sceneActors();
  if (!anyLinked(actors)) return;
  for (const actor of actors) scheduleReconcile(actor);
}

/** Reconciles an owner's companion (its scaling follows the owner's tier, skills and talents). @param {any} owner */
function refreshCompanionOf(owner) {
  const companion = getCompanion(owner);
  if (companion) scheduleReconcile(companion);
}

/** Binds the sheet button and the document hooks. Call once from the `init` hook. */
export function initCompanion() {
  Hooks.on('renderApplicationV2', onRenderSheet);
  Hooks.on('updateToken', (/** @type {any} */ _token, /** @type {any} */ changes) => {
    if (changes && (Object.hasOwn(changes, 'x') || Object.hasOwn(changes, 'y') || Object.hasOwn(changes, 'elevation'))) refreshScene();
  });
  Hooks.on('updateActor', (/** @type {any} */ actor, /** @type {any} */ changes) => {
    const own = changes?.flags?.[MODULE_ID];
    if (own?.[COMPANION_FLAG] !== undefined || own?.markers !== undefined) refreshScene();
    if (own?.[COMPANION_FLAG] !== undefined) {
      scheduleReconcile(actor);
      refreshCompanionOf(actor);
    }
    if (changes?.system?.skills || changes?.system?.level !== undefined) refreshCompanionOf(actor);
  });
  for (const hook of ['createItem', 'deleteItem']) {
    Hooks.on(hook, (/** @type {any} */ item) => {
      if (item?.parent?.documentName === 'Actor') refreshCompanionOf(item.parent);
    });
  }
  Hooks.on('canvasReady', () => refreshScene());
}
