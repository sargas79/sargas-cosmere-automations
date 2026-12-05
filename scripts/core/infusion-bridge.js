// @ts-check
/**
 * Infusion bridge: answers "is this character infused with surge X?" for the Radiant features.
 *
 *   isInfused(actor, 'grv')        // true when sargas-cosmere-infusion says so (or the manual list does, without that module)
 *   infusedSurges(actor)           // ['grv', 'adh']
 *   infusionMatches(actor, 'grv')  // how: 'self' | 'target' | 'effect', and which infusion
 *
 * With sargas-cosmere-infusion active its API (`getInfusions(actor)`) is the only source: infusions are stored on the caster,
 * a character counts when it is the caster of a self infusion, one of the targets of any infusion, or carries a marker or
 * sub-effect that points to one (rules/infusion.js). Without that module, a manual list on the actor stands in
 * (`flags.sargas-cosmere-automations.infused`), edited from a button in the sheet header.
 */
import { COMPAT, MODULE_ID } from '../constants.js';
import { MANUAL_FLAG, infusedSurges as surgesFrom, infusionMatches as matchesFrom, normalizeManual, withManual } from '../rules/infusion.js';
import { SURGE_KEYS } from '../rules/surges.js';
import { allActors } from './effects.js';
import { isModuleActive } from './env.js';
import { askPick } from './dialogs.js';
import { run as relayRun } from './relay.js';
import { scheduleReconcile } from './status-sync.js';
import { error } from './log.js';

/** The other module's API, or null when it is not active or has none. @returns {any | null} */
export function infusionApi() {
  if (!isModuleActive(COMPAT.infusionId)) return null;
  return game.modules.get(COMPAT.infusionId)?.api ?? null;
}

/** Is sargas-cosmere-infusion doing the tracking? */
export const infusionActive = () => infusionApi() !== null;

/** The infusions an actor holds as caster, as stored by sargas-cosmere-infusion. @param {any} actor @returns {any[]} */
export function casterInfusions(actor) {
  try {
    const list = infusionApi()?.getInfusions?.(actor);
    return Array.isArray(list) ? list : [];
  } catch {
    return [];
  }
}

/** The surges the manual list holds for an actor. @param {any} actor @returns {string[]} */
export const manualInfusions = (actor) => normalizeManual(actor?.getFlag?.(MODULE_ID, MANUAL_FLAG));

/**
 * Sets one surge on or off in an actor's manual list.
 * @param {any} actor
 * @param {string} surge
 * @param {boolean} on
 * @returns {Promise<boolean>}
 */
export async function setManualInfusion(actor, surge, on) {
  if (!actor?.uuid || !SURGE_KEYS.includes(surge)) return false;
  return (await relayRun('setFlag', { uuid: actor.uuid, scope: MODULE_ID, key: MANUAL_FLAG, value: withManual(manualInfusions(actor), surge, on) })).ok;
}

/** Replaces an actor's manual list. @param {any} actor @param {string[]} surges @returns {Promise<boolean>} */
export async function setManualInfusions(actor, surges) {
  if (!actor?.uuid) return false;
  return (await relayRun('setFlag', { uuid: actor.uuid, scope: MODULE_ID, key: MANUAL_FLAG, value: normalizeManual(surges) })).ok;
}

/** The uuids that stand for an actor: itself and its tokens. @param {any} actor @returns {string[]} */
function uuidsOf(actor) {
  /** @type {string[]} */
  const uuids = [actor.uuid];
  if (actor.token?.uuid) uuids.push(actor.token.uuid);
  for (const token of actor.getActiveTokens?.() ?? []) if (token?.document?.uuid) uuids.push(token.document.uuid);
  return uuids;
}

/** The infusion references on an actor's effects (the other module's marker and sub-effect flags). @param {any} actor */
function effectRefs(actor) {
  /** @type {Array<{ infusionId?: string, casterUuid?: string }>} */
  const refs = [];
  for (const effect of actor.effects ?? []) {
    const flags = effect?.flags?.[COMPAT.infusionId];
    for (const ref of [flags?.marker, flags?.sub]) if (ref?.infusionId) refs.push({ infusionId: ref.infusionId, casterUuid: ref.casterUuid });
  }
  return refs;
}

/**
 * How an actor is infused (with one surge, or any when omitted). Empty without sargas-cosmere-infusion.
 * @param {any} actor
 * @param {string} [surge]
 * @returns {import('../rules/infusion.js').InfusionMatch[]}
 */
export function infusionMatches(actor, surge) {
  if (!actor?.uuid || !infusionActive()) return [];
  const casters = allActors()
    .map((caster) => ({ casterUuid: /** @type {string} */ (caster.uuid), infusions: casterInfusions(caster) }))
    .filter((entry) => entry.infusions.length > 0);
  return matchesFrom(casters, { uuids: uuidsOf(actor), effects: effectRefs(actor) }, surge);
}

/**
 * The surges an actor is infused with.
 * @param {any} actor
 * @returns {string[]}
 */
export function infusedSurges(actor) {
  if (!actor?.uuid) return [];
  if (!infusionActive()) return manualInfusions(actor);
  const casters = allActors().map((caster) => ({ casterUuid: /** @type {string} */ (caster.uuid), infusions: casterInfusions(caster) }));
  return surgesFrom(casters, { uuids: uuidsOf(actor), effects: effectRefs(actor) });
}

/**
 * Is the actor infused with this surge?
 * @param {any} actor
 * @param {string} surge
 * @returns {boolean}
 */
export function isInfused(actor, surge) {
  if (!actor?.uuid) return false;
  return infusionActive() ? infusionMatches(actor, surge).length > 0 : manualInfusions(actor).includes(surge);
}

/* --- Manual toggle: a button in the sheet header, only while sargas-cosmere-infusion is not doing the tracking --- */

const t = (/** @type {string} */ key, /** @type {Record<string, string | number>} */ data) => (data ? game.i18n.format(key, data) : game.i18n.localize(key));

/** Asks which surges the actor is infused with and saves the answer. @param {any} actor */
export async function askManualInfusions(actor) {
  const picked = await askPick({
    title: t('SARGAS_CA.Infusion.Title', { name: actor.name }),
    label: t('SARGAS_CA.Infusion.Label'),
    options: SURGE_KEYS.map((key) => ({ value: key, label: t(`SARGAS_CA.Surges.${key}`) })),
    max: SURGE_KEYS.length,
    checked: manualInfusions(actor),
  });
  if (picked) await setManualInfusions(actor, picked);
}

/** @param {any} app @param {HTMLElement} element */
function onRenderSheet(app, element) {
  try {
    const actor = app?.document;
    if (actor?.documentName !== 'Actor' || !actor.isOwner || infusionActive() || !actor.items?.size) return;
    const header = element.querySelector('.window-header');
    if (!header || header.querySelector('.sargas-ca-infusion')) return;
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'header-control icon fa-solid fa-wand-sparkles sargas-ca-infusion';
    button.dataset.tooltip = t('SARGAS_CA.Infusion.Button');
    button.setAttribute('aria-label', t('SARGAS_CA.Infusion.Button'));
    button.addEventListener('click', (event) => {
      event.preventDefault();
      askManualInfusions(actor).catch((err) => error('Could not save the infusions', err));
    });
    header.querySelector('[data-action="close"]')?.before(button) ?? header.append(button);
  } catch (err) {
    error('Could not add the infusion button to a sheet', err);
  }
}

/** Binds the sheet button and the reconcile hook. Call once from the `init` hook. */
export function initInfusionBridge() {
  Hooks.on('renderApplicationV2', onRenderSheet);
  Hooks.on('updateActor', (/** @type {any} */ actor, /** @type {any} */ changes) => {
    if (changes?.flags?.[MODULE_ID]?.[MANUAL_FLAG] !== undefined || changes?.flags?.[COMPAT.infusionId] !== undefined) scheduleReconcile(actor);
  });
}
