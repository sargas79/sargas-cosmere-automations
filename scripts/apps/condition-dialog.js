// @ts-check
/**
 * The small dialog behind Shift-click on a status in the token HUD: duration and, for some conditions, bracket data.
 */
import { applyCondition } from '../core/conditions.js';
import { AFFLICTED_TYPES, ATTRIBUTES, CONDITIONS, parseConditionForm } from '../rules/conditions.js';
import { warn } from '../core/log.js';

/** @param {string | undefined} key @param {string} [fallback] */
const t = (key, fallback = key ?? '') => (key && game.i18n.has(key) ? game.i18n.localize(key) : fallback);

/** @param {string} name @param {string} label @param {string} control */
const row = (name, label, control) => `<div class="form-group"><label for="sargas-ca-cd-${name}">${label}</label><div class="form-fields">${control}</div></div>`;

/** @param {string} status */
function formHtml(status) {
  const input = (/** @type {string} */ name, /** @type {string} */ type, /** @type {string} */ extra = '') => `<input id="sargas-ca-cd-${name}" name="${name}" type="${type}" ${extra}>`;
  let html = row('rounds', t('SARGAS_CA.Conditions.Dialog.Rounds'), input('rounds', 'number', 'min="0" step="1" value=""'));
  html += row('untilEndOfNextTurn', t('SARGAS_CA.Conditions.Dialog.UntilTurnEnd'), input('untilEndOfNextTurn', 'checkbox'));
  if (status === 'afflicted') {
    html += row('formula', t('SARGAS_CA.Conditions.Dialog.Formula'), input('formula', 'text', 'placeholder="1d4"'));
    const types = AFFLICTED_TYPES.map((id) => `<option value="${id}" ${id === 'vital' ? 'selected' : ''}>${t(CONFIG.COSMERE?.damageTypes?.[id]?.label, id)}</option>`).join('');
    html += row('damageType', t('SARGAS_CA.Conditions.Dialog.DamageType'), `<select id="sargas-ca-cd-damageType" name="damageType">${types}</select>`);
  } else if (status === 'enhanced') {
    const attrs = ATTRIBUTES.map((id) => `<option value="${id}">${t(CONFIG.COSMERE?.attributes?.[id]?.label, id)}</option>`).join('');
    html += row('attribute', t('SARGAS_CA.Conditions.Dialog.Attribute'), `<select id="sargas-ca-cd-attribute" name="attribute">${attrs}</select>`);
    html += row('bonus', t('SARGAS_CA.Conditions.Dialog.Bonus'), input('bonus', 'number', 'step="1" value="1"'));
  } else if (status === 'exhausted') {
    html = row('penalty', t('SARGAS_CA.Conditions.Dialog.Penalty'), input('penalty', 'number', 'min="1" step="1" value="1"'));
  }
  return html;
}

/**
 * Asks for the duration and data of a condition, then applies it.
 * @param {any} actor
 * @param {string} status
 */
export async function askCondition(actor, status) {
  const name = t(CONFIG.statusEffects.find((/** @type {any} */ s) => s.id === status)?.name, status);
  /** @type {Record<string, any> | null} */
  const form = await foundry.applications.api.DialogV2.prompt({
    window: { title: game.i18n.format('SARGAS_CA.Conditions.Dialog.Title', { name, actor: actor.name }) },
    content: formHtml(status),
    rejectClose: false,
    ok: {
      label: t('SARGAS_CA.Conditions.Dialog.Apply'),
      callback: (/** @type {any} */ _event, /** @type {any} */ button) => ({ ...new foundry.applications.ux.FormDataExtended(button.form).object }),
    },
  });
  if (!form) return null;
  const parsed = parseConditionForm(status, form);
  if (!parsed.ok) {
    ui.notifications.error(`SARGAS_CA.Conditions.Errors.${parsed.error}`, { localize: true });
    return null;
  }
  return applyCondition(actor, status, parsed.options);
}

/** Intercepts Shift-click on a status in the token HUD. Call once from the `init` hook. */
export function initConditionDialog() {
  Hooks.on('renderTokenHUD', (/** @type {any} */ hud, /** @type {HTMLElement} */ html) => {
    try {
      const actor = hud.object?.actor ?? hud.document?.actor;
      if (!actor) return;
      for (const button of html.querySelectorAll('[data-status-id]')) {
        const status = /** @type {HTMLElement} */ (button).dataset.statusId ?? '';
        if (!CONDITIONS.includes(status) && !['depleted', 'diminished'].includes(status)) continue;
        button.addEventListener(
          'click',
          (event) => {
            if (!(/** @type {MouseEvent} */ (event)).shiftKey) return;
            event.preventDefault();
            event.stopImmediatePropagation();
            askCondition(actor, status).catch((err) => warn('Could not apply the condition', err));
          },
          true,
        );
      }
    } catch (err) {
      warn('Could not add the duration dialog to the token HUD', err);
    }
  });
}
