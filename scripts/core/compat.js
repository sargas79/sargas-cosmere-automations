// @ts-check
/**
 * Compatibility checks, run once at `ready` on a GM client:
 * - warns when the cosmere-rpg system is not the supported 3.1.x line,
 * - warns when the Stormlight Handbook module is missing or disabled,
 * - logs whether sargas-cosmere-infusion is active (features it covers are skipped through `skipIf`).
 *
 * The warning is shown once for a given situation: what was warned about is remembered per GM browser in a client
 * setting, so a reload does not repeat it, but a new system version or a newly missing module does warn again.
 * The console always gets the full report.
 */
import { COMPAT, MODULE_ID, SETTINGS } from '../constants.js';
import { classifySystemVersion } from '../rules/version.js';
import { isModuleActive } from './env.js';
import { log, warn } from './log.js';

/** The facts about the environment, as plain data. */
export function compatReport() {
  const version = game.system?.version ?? null;
  const has = (/** @type {string} */ id) => game.modules.has(id);
  return {
    foundry: game.version ?? null,
    system: {
      id: game.system?.id ?? null,
      version,
      status: classifySystemVersion(version, { minimum: COMPAT.systemMinimum, supported: COMPAT.systemSupported }),
    },
    handbook: { installed: has(COMPAT.handbookId), active: isModuleActive(COMPAT.handbookId) },
    infusion: { installed: has(COMPAT.infusionId), active: isModuleActive(COMPAT.infusionId) },
  };
}

/**
 * The problems worth telling the GM about, as `[language key, format data]` pairs.
 * @param {ReturnType<typeof compatReport>} report
 * @returns {Array<[string, Record<string, string>]>}
 */
export function compatProblems(report) {
  /** @type {Array<[string, Record<string, string>]>} */
  const problems = [];
  const version = String(report.system.version ?? '?');
  if (report.system.status === 'older') problems.push(['SARGAS_CA.Compat.SystemOlder', { version, supported: `${COMPAT.systemSupported}.x` }]);
  if (report.system.status === 'newer') problems.push(['SARGAS_CA.Compat.SystemNewer', { version, supported: `${COMPAT.systemSupported}.x` }]);
  if (report.system.status === 'unknown') problems.push(['SARGAS_CA.Compat.SystemUnknown', { supported: `${COMPAT.systemSupported}.x` }]);
  if (!report.handbook.active) problems.push(['SARGAS_CA.Compat.NoHandbook', {}]);
  return problems;
}

/** A short text that changes when the situation changes, used to warn once per situation. @param {ReturnType<typeof compatReport>} report */
function signature(report) {
  return `${report.system.version}|${report.system.status}|handbook:${report.handbook.active}`;
}

/** Runs the checks. Does nothing for players. Call from the `ready` hook. */
export function checkCompat() {
  const report = compatReport();
  log(
    `compat: foundry ${report.foundry}, ${report.system.id} ${report.system.version} (${report.system.status}), ` +
      `handbook ${report.handbook.active ? 'active' : report.handbook.installed ? 'installed but disabled' : 'missing'}, ` +
      `sargas-cosmere-infusion ${report.infusion.active ? 'active (its features are skipped here)' : 'not active'}`,
  );
  if (!game.user.isGM) return report;

  const problems = compatProblems(report);
  const seen = game.settings.get(MODULE_ID, SETTINGS.compatAck);
  if (problems.length && seen !== signature(report)) {
    for (const [key, data] of problems) {
      const message = game.i18n.format(key, data);
      warn(message);
      ui.notifications.warn(message, { permanent: false });
    }
    game.settings.set(MODULE_ID, SETTINGS.compatAck, signature(report)).catch(() => {});
  }
  return report;
}
