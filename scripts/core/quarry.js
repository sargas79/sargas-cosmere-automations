// @ts-check
/**
 * Quarry: the one character a Hunter is pursuing. It is an actor marker of the kind `quarry` (core/markers.js) held by the
 * Hunter, with no expiry: it stays until the Hunter ends it or picks another one.
 *
 *   getQuarry(hunter)                    // the quarry actor, or null
 *   await setQuarry(hunter, target)      // replaces any earlier quarry
 *   await clearQuarry(hunter)
 *   quarryHolders(target)                // the Hunters whose quarry this is
 *
 * A header button on the sheet of a character with Seek Quarry sets the targeted token as the quarry or ends the pursuit.
 * When a quarry drops to 0 health the module hook `sargas-cosmere-automations.quarryDown` fires for each of its Hunters
 * (`{ actor: hunter, quarry }`), which Cold Eyes listens to.
 */
import { MODULE_HOOKS, SYSTEM_HOOKS } from '../constants.js';
import { matchFor } from '../data/handbook-ids.js';
import { QUARRY } from '../rules/hunter.js';
import { askChoice } from './dialogs.js';
import { allActors } from './effects.js';
import { clearMarker, hasMarker, markedTargets, setMarker } from './markers.js';
import { actorHasMatch } from './match.js';
import { error } from './log.js';

const SEEK_QUARRY = matchFor('talent.seek-quarry');

/**
 * The actor a Hunter is pursuing, or null.
 * @param {any} hunter
 * @returns {any | null}
 */
export function getQuarry(hunter) {
  const uuid = markedTargets(hunter, QUARRY)[0];
  return uuid ? (fromUuidSync(uuid, { strict: false }) ?? null) : null;
}

/** Is this actor the Hunter's quarry? @param {any} hunter @param {any} other */
export const isQuarry = (hunter, other) => hasMarker(hunter, QUARRY, other);

/**
 * Makes an actor the Hunter's quarry; an earlier quarry is released.
 * @param {any} hunter
 * @param {any} target
 * @returns {Promise<boolean>}
 */
export async function setQuarry(hunter, target) {
  if (!hunter?.uuid || !target?.uuid || hunter.uuid === target.uuid) return false;
  const before = markedTargets(hunter, QUARRY);
  if (!(await setMarker(hunter, QUARRY, target, { scope: 'duration' }))) return false;
  for (const uuid of before) {
    if (uuid !== target.uuid) await clearMarker(hunter, QUARRY, { uuid });
  }
  return true;
}

/** Ends the pursuit. @param {any} hunter @returns {Promise<boolean>} */
export async function clearQuarry(hunter) {
  let ok = true;
  for (const uuid of markedTargets(hunter, QUARRY)) ok = (await clearMarker(hunter, QUARRY, { uuid })) && ok;
  return ok;
}

/**
 * The actors whose quarry this is.
 * @param {any} target
 * @returns {any[]}
 */
export function quarryHolders(target) {
  if (!target?.uuid) return [];
  return allActors().filter((actor) => actor.uuid !== target.uuid && hasMarker(actor, QUARRY, target));
}

/* --- Sheet button --- */

const t = (/** @type {string} */ key, /** @type {Record<string, string | number>} */ data) => (data ? game.i18n.format(key, data) : game.i18n.localize(key));

/** The actor of the token the user has targeted. @returns {any | null} */
function targetedActor() {
  for (const token of game.user?.targets ?? []) {
    const actor = /** @type {any} */ (token).actor;
    if (actor?.uuid) return actor;
  }
  return null;
}

/**
 * Asks whether to take the targeted token as the quarry or end the pursuit.
 * @param {any} hunter
 */
export async function askQuarry(hunter) {
  const current = getQuarry(hunter);
  const target = targetedActor();
  /** @type {Array<{ value: string, label: string }>} */
  const options = [];
  if (target && target.uuid !== hunter.uuid) options.push({ value: 'set', label: t('SARGAS_CA.Quarry.SetTarget', { name: target.name }) });
  if (current) options.push({ value: 'clear', label: t('SARGAS_CA.Quarry.Clear', { name: current.name }) });
  if (!options.length) {
    ui.notifications.info(t('SARGAS_CA.Quarry.NeedTarget'));
    return;
  }
  const choice = await askChoice({
    title: t('SARGAS_CA.Quarry.Title', { name: hunter.name }),
    label: current ? t('SARGAS_CA.Quarry.Current', { name: current.name }) : t('SARGAS_CA.Quarry.None'),
    options,
  });
  if (choice === 'set' && target) await setQuarry(hunter, target);
  else if (choice === 'clear') await clearQuarry(hunter);
}

/**
 * @param {any} app
 * @param {HTMLElement} element
 */
function onRenderSheet(app, element) {
  try {
    const actor = app?.document;
    if (actor?.documentName !== 'Actor' || !actor.isOwner || !actorHasMatch(actor, SEEK_QUARRY) || !actor.items?.size) return;
    const header = element.querySelector('.window-header');
    if (!header || header.querySelector('.sargas-ca-quarry')) return;
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'header-control icon fa-solid fa-crosshairs sargas-ca-quarry';
    button.dataset.tooltip = t('SARGAS_CA.Quarry.Button');
    button.setAttribute('aria-label', t('SARGAS_CA.Quarry.Button'));
    button.addEventListener('click', (event) => {
      event.preventDefault();
      askQuarry(actor).catch((err) => error('Could not set the quarry', err));
    });
    header.querySelector('[data-action="close"]')?.before(button) ?? header.append(button);
  } catch (err) {
    error('Could not add the quarry button to a sheet', err);
  }
}

/**
 * `cosmere-rpg.applyDamage`: when it takes the actor to 0 health, tell the Hunters whose quarry it was. Runs on the client
 * that applied the damage.
 * @param {any} actor
 * @param {{ dealt?: number }} damage
 */
function onApplyDamage(actor, damage) {
  try {
    if (!(Number(damage?.dealt) > 0) || Number(actor?.system?.resources?.hea?.value ?? 1) > 0) return;
    for (const hunter of quarryHolders(actor)) Hooks.callAll(MODULE_HOOKS.quarryDown, { actor: hunter, quarry: actor });
  } catch (err) {
    error('Could not check the quarry after damage', err);
  }
}

/** Binds the sheet button and the damage hook. Call once from the `init` hook. */
export function initQuarry() {
  Hooks.on('renderApplicationV2', onRenderSheet);
  Hooks.on(SYSTEM_HOOKS.applyDamage, onApplyDamage);
}

/** Exposed for tests only. */
export const _testing = { onApplyDamage };
