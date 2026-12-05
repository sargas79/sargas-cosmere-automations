// @ts-check
/**
 * What a character is wearing, for the talents that care about Presentable armor or fitting clothing (Well Dressed, Customary
 * Garb). Armor is read from the equipped armor's Presentable trait. Clothing has no item data, so two toggles on the actor
 * (`flags.sargas-cosmere-automations.outfit.fashionable` and `.appropriate`) stand in for it; a header button on the character
 * sheet opens a small dialog for them. The button only shows for characters that own one of those talents.
 */
import { MODULE_ID } from '../constants.js';
import { matchFor } from '../data/handbook-ids.js';
import { dressedUp, wearsPresentableArmor } from '../rules/outfit.js';
import { escapeHtml } from '../rules/stances.js';
import { actorHasMatch } from './match.js';
import { run as relayRun } from './relay.js';
import { error } from './log.js';

const FLAG = 'outfit';

/** @param {any} actor */
const armorItems = (actor) => Array.from(actor?.items ?? []);

/** Presentable armor or the "fashionable clothing" toggle. @param {any} actor */
export const isFashionable = (actor) => dressedUp({ armor: wearsPresentableArmor(armorItems(actor)), toggle: actor?.getFlag?.(MODULE_ID, `${FLAG}.fashionable`) });

/** Presentable armor or the "clothing that suits the station" toggle. @param {any} actor */
export const isAppropriatelyDressed = (actor) => dressedUp({ armor: wearsPresentableArmor(armorItems(actor)), toggle: actor?.getFlag?.(MODULE_ID, `${FLAG}.appropriate`) });

const TALENTS = [matchFor('talent.well-dressed'), matchFor('talent.customary-garb')];

/** Opens the outfit dialog. @param {any} actor */
export async function askOutfit(actor) {
  const t = (/** @type {string} */ key) => game.i18n.localize(key);
  const row = (/** @type {string} */ name, /** @type {string} */ label) =>
    `<div class="form-group"><label>${escapeHtml(label)}</label><div class="form-fields"><input type="checkbox" name="${name}" ${actor.getFlag(MODULE_ID, `${FLAG}.${name}`) ? 'checked' : ''}></div></div>`;
  const result = await foundry.applications.api.DialogV2.prompt({
    window: { title: game.i18n.format('SARGAS_CA.Outfit.Title', { name: actor.name }) },
    content: `<p class="hint">${escapeHtml(t('SARGAS_CA.Outfit.Hint'))}</p>${row('fashionable', t('SARGAS_CA.Outfit.Fashionable'))}${row('appropriate', t('SARGAS_CA.Outfit.Appropriate'))}`,
    rejectClose: false,
    ok: {
      label: t('SARGAS_CA.Dialogs.Ok'),
      callback: (/** @type {any} */ _event, /** @type {any} */ button) => ({ fashionable: button.form.elements.fashionable.checked, appropriate: button.form.elements.appropriate.checked }),
    },
  });
  if (!result) return;
  await relayRun('setFlag', { uuid: actor.uuid, scope: MODULE_ID, key: FLAG, value: result });
}

/**
 * @param {any} app
 * @param {HTMLElement} element
 */
function onRenderSheet(app, element) {
  try {
    const actor = app?.document;
    if (actor?.documentName !== 'Actor' || !actor.isOwner || !TALENTS.some((match) => actorHasMatch(actor, match) && !!actor.items?.size)) return;
    const header = element.querySelector('.window-header');
    if (!header || header.querySelector('.sargas-ca-outfit')) return;
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'header-control icon fa-solid fa-shirt sargas-ca-outfit';
    button.dataset.tooltip = game.i18n.localize('SARGAS_CA.Outfit.Button');
    button.setAttribute('aria-label', game.i18n.localize('SARGAS_CA.Outfit.Button'));
    button.addEventListener('click', (event) => {
      event.preventDefault();
      askOutfit(actor).catch((err) => error('Could not save the outfit', err));
    });
    header.querySelector('[data-action="close"]')?.before(button) ?? header.append(button);
  } catch (err) {
    error('Could not add the outfit button to a sheet', err);
  }
}

/** Adds the header button to character sheets. Call once from the `init` hook. */
export function initOutfit() {
  Hooks.on('renderApplicationV2', onRenderSheet);
}
