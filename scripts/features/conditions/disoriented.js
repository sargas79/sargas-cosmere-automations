// @ts-check
/**
 * Disoriented (Handbook p. 293): disadvantage on Perception tests; using a reaction shows a warning (it is not
 * blocked); a reminder that senses count as obscured rides on the roll note.
 */
import { disorientedMod, isReaction } from '../../rules/condition-rolls.js';

/** @type {import('../../rules/feature-descriptor.js').FeatureDescriptor} */
export const disoriented = {
  id: 'condition.disoriented',
  group: 'conditions',
  match: { status: 'disoriented' },
  defaultMode: 'auto',
  rollMods: (ctx) => disorientedMod(ctx, game.i18n.localize('SARGAS_CA.Conditions.Disoriented.RollLabel')),
  hooks: {
    preUseItem(ctx) {
      if (isReaction(ctx.item)) ui.notifications.warn(game.i18n.format('SARGAS_CA.Conditions.Disoriented.Reaction', { name: ctx.actor.name }));
    },
  },
};
