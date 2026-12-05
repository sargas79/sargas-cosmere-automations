// @ts-check
/**
 * Tension talents (Handbook pp. 231-233) that the module automates. The surge action itself is rolled by the Handbook and
 * sargas-cosmere-infusion tracks any infusion it creates and the Hardened Defense it grants; Clothsmith, Extended Tension, Fine Control,
 * Rigged Weaponry and Stormlight Reclamation are infusion features, Cloth Mastery and Surface Tension are manual (see the README).
 *
 * - Tension Parry: a button on attack cards against Physical defense that hit the character or an ally in reach (core/reaction-defense.js).
 *   Pressing it pays 1 Investiture and adds 2 to the target's Physical defense for that card: the attack turns into a miss when its total
 *   no longer reaches the raised defense. The Hardened Defense effect itself is the infusion module's.
 */
import { currentInvestiture } from '../../../core/investiture.js';
import { matchFor } from '../../../data/handbook-ids.js';
import { HARDENED_BONUS } from '../../../rules/stoneward.js';
import { t } from '../../talents/shared.js';

/** @type {import('../../../rules/feature-descriptor.js').FeatureDescriptor} */
export const tensionParry = {
  id: 'talent.tsn.tension-parry',
  group: 'surges.tension',
  match: matchFor('talent.tsn.tension-parry'),
  defaultMode: 'prompt',
  hooks: {
    reactionDefense(ctx) {
      if (ctx.defenseType !== 'phy' || currentInvestiture(ctx.actor) < 1) return;
      ctx.offer({
        id: 'tension-parry',
        label: t('SARGAS_CA.Talents.TensionParry.Button'),
        icon: 'fa-solid fa-shirt',
        cost: 1,
        allies: true,
        defenseBonus: HARDENED_BONUS,
        tooltip: t('SARGAS_CA.Talents.TensionParry.Tooltip', { bonus: HARDENED_BONUS }),
      });
    },
  },
};
