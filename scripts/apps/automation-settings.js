// @ts-check
/**
 * "Automation settings" menu: every feature, grouped, with an Auto / Prompt / Off selector and Reset to defaults.
 */
import { MODE_LIST, MODULE_ID } from '../constants.js';
import { listFeatures } from '../core/feature-store.js';
import { isModuleActive, localizeOr, moduleTitle } from '../core/env.js';
import { groupFeatures } from '../rules/modes.js';
import { showHandbookCheck } from '../core/handbook-check.js';
import { getModeMap, resetModes, setModes } from '../core/modes.js';

const { ApplicationV2, HandlebarsApplicationMixin } = foundry.applications.api;

/** Readable fallback for a group id that has no language entry: `talents.agent` -> `Talents / Agent`. @param {string} group */
function prettyGroup(group) {
  return group
    .split('.')
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(' / ');
}

export class AutomationSettingsApp extends HandlebarsApplicationMixin(ApplicationV2) {
  static DEFAULT_OPTIONS = {
    id: `${MODULE_ID}-automation-settings`,
    classes: ['sargas-ca', 'sargas-ca-settings'],
    tag: 'form',
    window: {
      title: 'SARGAS_CA.Settings.Menu.Title',
      icon: 'fa-solid fa-sliders',
      resizable: true,
    },
    position: { width: 640, height: 'auto' },
    form: {
      handler: this.onSubmit,
      closeOnSubmit: true,
      submitOnChange: false,
    },
    actions: {
      reset: this.onReset,
      checkIds: this.onCheckIds,
    },
  };

  static PARTS = {
    body: {
      template: `modules/${MODULE_ID}/templates/automation-settings.hbs`,
      scrollable: ['.sargas-ca-groups'],
    },
  };

  /** @override */
  async _prepareContext() {
    const modes = getModeMap();
    const features = listFeatures();
    const modeLabel = (/** @type {string} */ mode) => game.i18n.localize(`SARGAS_CA.Mode.${mode}`);

    const groups = groupFeatures(features).map(({ group, features: members }) => ({
      id: group,
      label: localizeOr(`SARGAS_CA.Groups.${group}`, prettyGroup(group)),
      features: members.map((feature) => {
        const mode = modes[feature.id];
        const skippedBy = feature.skipIf.filter(isModuleActive).map(moduleTitle);
        return {
          id: feature.id,
          label: localizeOr(feature.labelKey, feature.id),
          mode,
          isDefault: mode === feature.defaultMode,
          defaultLabel: modeLabel(feature.defaultMode),
          skippedBy: skippedBy.join(', '),
          options: MODE_LIST.map((value) => ({ value, label: modeLabel(value), selected: value === mode })),
        };
      }),
    }));

    return { groups, empty: groups.length === 0 };
  }

  /**
   * Save: read every selector and store the modes. Changes apply at once, no reload.
   * @this {AutomationSettingsApp}
   * @param {Event} _event
   * @param {HTMLFormElement} form
   */
  static async onSubmit(_event, form) {
    /** @type {Record<string, string>} */
    const map = {};
    for (const select of form.querySelectorAll('select[data-feature]')) {
      const element = /** @type {HTMLSelectElement} */ (select);
      map[/** @type {string} */ (element.dataset.feature)] = element.value;
    }
    await setModes(map);
    ui.notifications.info('SARGAS_CA.Settings.Menu.Saved', { localize: true });
  }

  /**
   * Reset every feature to its default mode and redraw the menu.
   * @this {AutomationSettingsApp}
   */
  static async onReset() {
    await resetModes();
    ui.notifications.info('SARGAS_CA.Settings.Menu.WasReset', { localize: true });
    await this.render();
  }

  /** Runs the Handbook ID check and shows the report. */
  static async onCheckIds() {
    await showHandbookCheck();
  }
}
