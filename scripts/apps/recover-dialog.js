// @ts-check
/**
 * The Recover split dialog: how much of the roll goes to health and how much to focus. The two number fields keep
 * each other within the roll (rules/recover-split.js `rebalance`).
 */
import { defaultSplit, maxima, rebalance } from '../rules/recover-split.js';

/** @param {string} key @param {Record<string, string | number>} [data] */
const t = (key, data) => (data ? game.i18n.format(key, data) : game.i18n.localize(key));

/**
 * @param {{ actor: any, total: number, healthMissing: number, focusMissing: number }} input
 * @returns {Promise<{ health: number, focus: number } | null>} The chosen split, or null when the dialog was closed.
 */
export async function askRecoverSplit({ actor, total, healthMissing, focusMissing }) {
  const limits = { total, healthMissing, focusMissing };
  const start = defaultSplit(limits);
  const cap = maxima(limits);
  const content = `
    <p class="sargas-ca-recover-total">${t('SARGAS_CA.Recover.Rolled', { name: foundry.utils.escapeHTML(actor.name), total })}</p>
    <div class="form-group">
      <label for="sargas-ca-rec-health">${t('SARGAS_CA.Recover.Health', { missing: healthMissing })}</label>
      <div class="form-fields"><input id="sargas-ca-rec-health" name="health" type="number" min="0" max="${cap.health}" step="1" value="${start.health}"></div>
    </div>
    <div class="form-group">
      <label for="sargas-ca-rec-focus">${t('SARGAS_CA.Recover.Focus', { missing: focusMissing })}</label>
      <div class="form-fields"><input id="sargas-ca-rec-focus" name="focus" type="number" min="0" max="${cap.focus}" step="1" value="${start.focus}"></div>
    </div>
    <p class="sargas-ca-recover-unused"></p>`;

  /** @type {{ health: number, focus: number } | null} */
  const result = await foundry.applications.api.DialogV2.wait({
    window: { title: t('SARGAS_CA.Recover.DialogTitle', { name: actor.name }) },
    content,
    rejectClose: false,
    buttons: [
      {
        action: 'apply',
        label: t('SARGAS_CA.Recover.Apply'),
        default: true,
        callback: (/** @type {any} */ _event, /** @type {any} */ button) => ({
          health: Number(button.form.elements.health.value),
          focus: Number(button.form.elements.focus.value),
        }),
      },
      { action: 'cancel', label: t('SARGAS_CA.Recover.Cancel'), callback: () => null },
    ],
    render: (/** @type {any} */ _event, /** @type {any} */ dialog) => {
      const root = /** @type {HTMLElement} */ (dialog.element);
      const health = /** @type {HTMLInputElement} */ (root.querySelector('[name=health]'));
      const focus = /** @type {HTMLInputElement} */ (root.querySelector('[name=focus]'));
      const unused = /** @type {HTMLElement} */ (root.querySelector('.sargas-ca-recover-unused'));
      const show = () => {
        const left = total - Number(health.value) - Number(focus.value);
        unused.textContent = left > 0 ? t('SARGAS_CA.Recover.Unused', { count: left }) : '';
      };
      health.addEventListener('input', () => {
        const next = rebalance(limits, 'health', Number(health.value));
        health.value = String(next.health);
        focus.value = String(next.focus);
        show();
      });
      focus.addEventListener('input', () => {
        const next = rebalance(limits, 'focus', Number(focus.value));
        health.value = String(next.health);
        focus.value = String(next.focus);
        show();
      });
      show();
    },
  });
  return result && typeof result === 'object' ? result : null;
}
