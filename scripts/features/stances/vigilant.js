// @ts-check
/**
 * Vigilant Stance (Handbook p. 115): while in it, Dodge and Reactive Strike cost 1 less focus (applied in the consume
 * dialog, core/consumption.js), and other stances can be entered for a lower action cost, which is only a reminder here
 * because the system tracks no action economy.
 */
import { HANDBOOK_IDS } from '../../data/handbook-ids.js';
import { END_STANCE_ID } from '../../rules/stances.js';
import { defineStance, isStanceItem, t } from './framework.js';

const DISCOUNTED = [HANDBOOK_IDS['action.dodge'].id, HANDBOOK_IDS['action.reactive_strike'].id];

export const vigilantStance = defineStance({
  stance: 'vigilant-stance',
  consumptionMods: (ctx) => (DISCOUNTED.includes(ctx.item?.system?.id) ? { resource: 'foc', delta: -1, label: t('SARGAS_CA.Stances.Vigilant.CostLabel') } : null),
  hooks: {
    // Runs before the mode changes, so this is still the stance being left.
    preModeActivateItem(ctx) {
      if (isStanceItem(ctx.item) && ctx.item.system.id !== END_STANCE_ID && ctx.item.system.id !== 'vigilant-stance') {
        ui.notifications.info(t('SARGAS_CA.Stances.Vigilant.OtherStances', { name: ctx.actor.name, stance: ctx.item.name }));
      }
    },
  },
});
