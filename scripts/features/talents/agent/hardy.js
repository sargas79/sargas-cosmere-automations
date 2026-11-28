// @ts-check
/**
 * Hardy (Handbook p. 77, also in the Warrior and other paths): maximum health rises by 1 for every level of the character.
 * A managed effect adds the level to the maximum health bonus and the system raises current health by the same amount.
 * The effect is skipped when the Handbook item already carries a change to that value, and it follows level changes.
 *
 * Shared by every specialty that offers Hardy; later milestones only verify it.
 */
import { matchFor } from '../../../data/handbook-ids.js';
import { PATHS } from '../../../rules/paths.js';
import { add } from '../../../rules/effect-changes.js';
import { dropProvidedChanges, t } from '../shared.js';

/** @type {import('../../../rules/feature-descriptor.js').FeatureDescriptor} */
export const hardy = {
  id: 'talent.hardy',
  group: 'talents.agent',
  match: matchFor('talent.hardy'),
  defaultMode: 'auto',
  effects(ctx) {
    const level = Math.floor(Number(ctx.actor?.system?.level));
    if (!(level > 0)) return [];
    return dropProvidedChanges(ctx, [{ key: 'max-health', name: t('SARGAS_CA.Talents.Hardy.EffectName'), changes: [add(PATHS.resourceMaxBonus('hea'), level)] }]);
  },
};
