// @ts-check
/**
 * The Handbook ID check on Foundry: reads the indexes of the premium module's Item packs, builds the report
 * (rules/handbook-check.js) and shows it in a dialog with a "Copy as JSON" button. GM only.
 */
import { COMPAT } from '../constants.js';
import { HANDBOOK_IDS } from '../data/handbook-ids.js';
import { buildReport } from '../rules/handbook-check.js';
import { isModuleActive } from './env.js';
import { warn } from './log.js';

const FIELDS = ['type', 'system.id', 'system.power', 'system.modality'];

/** Item packs of the Handbook module. */
function handbookPacks() {
  return Array.from(game.packs).filter((pack) => pack.metadata.packageName === COMPAT.handbookId && pack.documentName === 'Item');
}

/**
 * Runs the check. Returns null when the Handbook module is not installed or enabled.
 * @returns {Promise<import('../rules/handbook-check.js').Report | null>}
 */
export async function checkHandbookIds() {
  if (!isModuleActive(COMPAT.handbookId)) return null;
  /** @type {any[]} */
  const index = [];
  for (const pack of handbookPacks()) {
    const entries = await pack.getIndex({ fields: FIELDS });
    for (const entry of entries) index.push({ ...entry, pack: pack.collection, uuid: entry.uuid });
  }
  // Effects are not in the index: load only the items an id of ours points at.
  const wanted = new Set(Object.values(HANDBOOK_IDS).map((entry) => `${entry.type}|${entry.id}`));
  await Promise.all(
    index
      .filter((entry) => wanted.has(`${entry.type}|${entry.system?.id}`))
      .map(async (entry) => {
        try {
          const doc = await fromUuid(entry.uuid);
          entry.effects = Array.from(doc?.effects ?? []).map((/** @type {any} */ effect) => ({ changes: effect.changes ?? [] }));
        } catch (err) {
          warn(`Could not read the effects of ${entry.uuid}`, err);
        }
      }),
  );
  return buildReport(HANDBOOK_IDS, index);
}

/** @param {string} text */
const escapeHtml = (text) => text.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c] ?? c);

/** Runs the check and shows the result. Used by the settings menu button. */
export async function showHandbookCheck() {
  if (!game.user.isGM) return null;
  if (!isModuleActive(COMPAT.handbookId)) {
    ui.notifications.warn('SARGAS_CA.IdCheck.NoHandbook', { localize: true });
    return null;
  }
  const report = await checkHandbookIds();
  if (!report) return null;
  const i18n = game.i18n;
  const section = (/** @type {string} */ key, /** @type {string[]} */ lines) =>
    `<h4>${i18n.localize(key)} (${lines.length})</h4>${lines.length ? `<ul>${lines.map((l) => `<li>${escapeHtml(l)}</li>`).join('')}</ul>` : '<p>-</p>'}`;
  const content = `<div class="sargas-ca-idcheck">
    <p>${i18n.format('SARGAS_CA.IdCheck.Summary', { checked: report.checked, found: report.found })}</p>
    ${section('SARGAS_CA.IdCheck.Missing', report.missing.map((m) => `${m.feature}: ${m.expected.id}${m.suggestion ? ` -> ${m.suggestion.id}${m.suggestion.power ? ` (${m.suggestion.power})` : ''}` : ''}`))}
    ${section('SARGAS_CA.IdCheck.Ambiguous', report.ambiguous.map((a) => `${a.feature}: ${a.count} (${a.powers.map((p) => p ?? '-').join(', ')})`))}
    ${section('SARGAS_CA.IdCheck.WithEffects', report.withEffects.map((e) => `${e.feature}: ${e.item} (${e.effects})`))}
    ${section('SARGAS_CA.IdCheck.Unverified', report.unverified)}
  </div>`;
  const json = JSON.stringify(report, null, 2);
  await foundry.applications.api.DialogV2.wait({
    window: { title: 'SARGAS_CA.IdCheck.Title', resizable: true },
    position: { width: 560 },
    content,
    rejectClose: false,
    buttons: [
      {
        action: 'copy',
        label: i18n.localize('SARGAS_CA.IdCheck.Copy'),
        icon: 'fa-solid fa-copy',
        callback: async () => {
          await game.clipboard.copyPlainText(json);
          ui.notifications.info('SARGAS_CA.IdCheck.Copied', { localize: true });
        },
      },
      { action: 'close', label: i18n.localize('SARGAS_CA.IdCheck.Close'), default: true },
    ],
  });
  return report;
}
