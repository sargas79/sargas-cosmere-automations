// @ts-check
/**
 * Focused (Handbook p. 294): abilities that cost focus cost 1 less (never below 0). Applied in the consume dialog
 * (core/consumption.js); a use that skips the dialog consumes nothing in this system version.
 */

/** @type {import('../../rules/feature-descriptor.js').FeatureDescriptor} */
export const focused = {
  id: 'condition.focused',
  group: 'conditions',
  match: { status: 'focused' },
  defaultMode: 'auto',
  consumptionMods: () => ({ resource: 'foc', delta: -1, label: game.i18n.localize('SARGAS_CA.Conditions.Focused.Label') }),
};
