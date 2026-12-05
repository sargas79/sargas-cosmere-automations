// @ts-check
/**
 * Edgedancer talents (Handbook pp. 146-148) that the module automates. The four Ideals and the shared bond talents (Invested, Deepened
 * Bond, Take Squire, Wound Regeneration) are handled by features/radiant/core; Third Ideal and Fourth Ideal are manual (see the README).
 *
 * - Edgedancer's Grace: while the character has Investiture, Dodge costs no focus in the consume dialog. The extra reaction itself is
 *   not tracked by the system; the cost drop applies to every Dodge while there is Investiture, so the table keeps to the one extra.
 */
import { currentInvestiture } from '../../../core/investiture.js';
import { matchFor } from '../../../data/handbook-ids.js';
import { t } from '../../talents/shared.js';

/** @type {import('../../../rules/feature-descriptor.js').FeatureDescriptor} */
export const edgedancersGrace = {
  id: 'talent.edgedancers-grace',
  group: 'radiant.edgedancer',
  match: matchFor('talent.edgedancers-grace'),
  defaultMode: 'auto',
  consumptionMods(ctx) {
    if (ctx.item?.system?.id !== matchFor('action.dodge').id || currentInvestiture(ctx.actor) < 1) return null;
    return { resource: 'foc', delta: -1, label: t('SARGAS_CA.Talents.EdgedancersGrace.CostLabel') };
  },
};
