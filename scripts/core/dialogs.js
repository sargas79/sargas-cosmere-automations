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

/**
 * Asks to pick one of a few options.
 * @param {{ title: string, label: string, options: Array<{ value: string, label: string }> }} input
 * @returns {Promise<string | null>} The chosen value, or null when the dialog was closed.
 */
export async function askChoice({ title, label, options }) {
  const { DialogV2 } = foundry.applications.api;
  const list = options.map((o, i) => `<option value="${escapeHtml(o.value)}"${i === 0 ? ' selected' : ''}>${escapeHtml(o.label)}</option>`).join('');
  const result = await DialogV2.prompt({
    window: { title },
    content: `<div class="form-group"><label>${escapeHtml(label)}</label><select name="choice">${list}</select></div>`,
    rejectClose: false,
    ok: { label: game.i18n.localize('SARGAS_CA.Dialogs.Ok'), callback: (/** @type {any} */ _event, /** @type {any} */ button) => button.form.elements.choice.value },
  });
  return typeof result === 'string' && options.some((o) => o.value === result) ? result : null;
}

/**
 * Asks to tick some of a list, at most `max`.
 * @param {{ title: string, label: string, options: Array<{ value: string, label: string }>, max: number, checked?: string[] }} input `checked`: values ticked when the dialog opens.
 * @returns {Promise<string[] | null>} The ticked values (cut to `max`), or null when the dialog was closed.
 */
export async function askPick({ title, label, options, max, checked = [] }) {
  const { DialogV2 } = foundry.applications.api;
  const boxes = options.map((o) => `<label class="checkbox"><input type="checkbox" name="pick" value="${escapeHtml(o.value)}"${checked.includes(o.value) ? ' checked' : ''}> ${escapeHtml(o.label)}</label>`).join('');
  const result = await DialogV2.prompt({
    window: { title },
    content: `<p>${escapeHtml(label)} (${escapeHtml(game.i18n.format('SARGAS_CA.Dialogs.UpTo', { max }))})</p><div class="sargas-ca-pick">${boxes}</div>`,
    rejectClose: false,
    ok: {
      label: game.i18n.localize('SARGAS_CA.Dialogs.Ok'),
      callback: (/** @type {any} */ _event, /** @type {any} */ button) => Array.from(button.form.querySelectorAll('input[name="pick"]:checked'), (/** @type {any} */ box) => String(box.value)),
    },
  });
  if (!Array.isArray(result)) return null;
  return result.filter((value) => options.some((o) => o.value === value)).slice(0, Math.max(0, max));
}
