// @ts-check
/** Two small questions for the player, used by talents that need a number or a yes before they spend something. */
import { escapeHtml } from '../rules/stances.js';

/**
 * Asks for a whole number.
 * @param {{ title: string, label: string, value: number, min?: number, max?: number }} options
 * @returns {Promise<number | null>} Null when the dialog was closed.
 */
export async function askNumber({ title, label, value, min = 0, max = 99 }) {
  const { DialogV2 } = foundry.applications.api;
  const result = await DialogV2.prompt({
    window: { title },
    content: `<div class="form-group"><label>${escapeHtml(label)}</label><input type="number" name="amount" value="${value}" min="${min}" max="${max}" step="1" autofocus></div>`,
    rejectClose: false,
    ok: { label: game.i18n.localize('SARGAS_CA.Dialogs.Ok'), callback: (/** @type {any} */ _event, /** @type {any} */ button) => button.form.elements.amount.valueAsNumber },
  });
  if (typeof result !== 'number' || !Number.isFinite(result)) return null;
  return Math.min(max, Math.max(min, Math.trunc(result)));
}

/**
 * Asks yes or no.
 * @param {{ title: string, text: string }} options
 * @returns {Promise<boolean>}
 */
export async function askConfirm({ title, text }) {
  const { DialogV2 } = foundry.applications.api;
  const answer = await DialogV2.confirm({ window: { title }, content: `<p>${escapeHtml(text)}</p>`, rejectClose: false });
  return answer === true;
}
