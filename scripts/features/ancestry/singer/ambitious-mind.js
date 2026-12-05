// @ts-check
/**
 * Ambitious Mind (Handbook p. 34): Cognitive defense +2 as a managed effect (skipped when the Handbook item already has it). The
 * Voidspren test after a Complication is manual (see the README).
 */
import { matchFor } from '../../../data/handbook-ids.js';
import { add } from '../../../rules/effect-changes.js';
import { PATHS } from '../../../rules/paths.js';
import { AMBITIOUS_DEFENSE } from '../../../rules/singer.js';
import { dropProvidedChanges, t } from '../../talents/shared.js';

/** @type {import('../../../rules/feature-descriptor.js').FeatureDescriptor} */
export const ambitiousMind = {
  id: 'talent.ambitious-mind',
  group: 'ancestry.singer',
  match: matchFor('talent.ambitious-mind'),
  defaultMode: 'auto',
  effects: (ctx) => dropProvidedChanges(ctx, [{ key: 'defense', name: t('SARGAS_CA.Talents.AmbitiousMind.EffectName'), changes: [add(PATHS.defenseBonus('cog'), AMBITIOUS_DEFENSE)] }]),
};
