// @ts-check
/**
 * Adhesion talents that the module automates. The surge action is rolled by the Handbook and its infusions are
 * tracked by sargas-cosmere-infusion; Adhesive Trap, Binding Shot, Binding Strike, Distant Surgebinding (id `distant-adhesion`),
 * Extended Adhesion and Stormlight Reclamation are infusion features and Superior Bond is manual (see the README).
 *
 * - Living Adhesion: attacks against a character carrying that infusion's Restrained effect have an advantage. The effect itself (and the
 *   Restrained status) comes from sargas-cosmere-infusion. The effect only exists when the caster has the talent, so the target needs no check.
 */
import { COMPAT } from '../../../constants.js';
import { carriesLivingAdhesion } from '../../../rules/adhesion.js';
import { t } from '../../talents/warrior/common.js';

/**
 * Applies to any character, since the one stuck need not have the talent (the caster does).
 * @type {import('../../../rules/feature-descriptor.js').FeatureDescriptor}
 */
export const livingAdhesionTarget = {
  id: 'surges.living-adhesion-target',
  group: 'surges.adhesion',
  defaultMode: 'auto',
  targetRollMods(ctx) {
    if (!ctx.isAttack || !carriesLivingAdhesion(ctx.actor.effects, COMPAT.infusionId)) return null;
    return { advantage: true, label: t('SARGAS_CA.Talents.LivingAdhesion.RollLabel') };
  },
};
