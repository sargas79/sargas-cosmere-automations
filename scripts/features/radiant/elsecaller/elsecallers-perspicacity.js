// @ts-check
/**
 * Elsecaller's Perspicacity (Handbook p. 151). The four Ideals and the shared bond talents (Invested, Deepened Bond, Take Squire, Wound
 * Regeneration) are handled by features/radiant/core; Third Ideal and Fourth Ideal are manual (see the README).
 *
 * - While the character has Investiture: advantage on Deduction tests and on tests made as part of a reaction (an item that costs a
 *   reaction, or the test a reaction button of this module rolls). Tests that peer between realms get it when the roll dialog's
 *   switch is on, offered on Transformation and Transportation tests; a roll made without the dialog does not get it.
 */
import { isReactionRoll } from '../../../core/reaction-defense.js';
import { currentInvestiture } from '../../../core/investiture.js';
import { matchFor } from '../../../data/handbook-ids.js';
import { isReaction } from '../../../rules/condition-rolls.js';
import { perspicacityMod } from '../../../rules/elsecaller.js';
import { t } from '../../talents/shared.js';

/** @type {import('../../../rules/feature-descriptor.js').FeatureDescriptor} */
export const elsecallersPerspicacity = {
  id: 'talent.elsecallers-perspicacity',
  group: 'radiant.elsecaller',
  match: matchFor('talent.elsecallers-perspicacity'),
  defaultMode: 'auto',
  rollMods: (ctx) =>
    perspicacityMod(
      { investiture: currentInvestiture(ctx.actor), skillId: ctx.skillId, reaction: isReaction(ctx.item) || isReactionRoll(ctx.actor) },
      { label: t('SARGAS_CA.Talents.ElsecallersPerspicacity.RollLabel'), peeringLabel: t('SARGAS_CA.Talents.ElsecallersPerspicacity.Peering') },
    ),
};
