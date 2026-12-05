// @ts-check
/**
 * Swearing the Ideals (Handbook pp. 124 and 135-137, the same in every order).
 *
 * - First to Fourth Ideal: when the Ideal's goal completes, a prompt offers Empowered until the scene ends. Nothing is written for
 *   Investiture: the premium items already raise it, and Empowered refills it each turn (conditions/empowered.js).
 * - Second Ideal: while the Second Ideal is spoken and the character still has Investiture, the Enhance action costs none in the
 *   consume dialog. A Handbook action that already costs nothing is left as it is. Paying to maintain Enhance each turn is not
 *   tracked here (sargas-cosmere-infusion handles that upkeep).
 */
import { applyCondition, removeCondition } from '../../../core/conditions.js';
import { currentInvestiture } from '../../../core/investiture.js';
import { hasSpoken, idealOfGoalItem } from '../../../core/ideals.js';
import { registerPromptHandler } from '../../../core/prompt.js';
import { matchFor } from '../../../data/handbook-ids.js';
import { IDEALS, idealTalentKeys } from '../../../rules/radiant.js';
import { t } from '../../talents/shared.js';

/* --- Empowered when an Ideal is spoken --- */

/** Prompt handler of `talent.ideal.empowered`. */
export const empoweredHandler = {
  async apply({ actor }) {
    const result = await applyCondition(actor, 'empowered', { untilSceneEnd: true });
    if (!result.ok) throw new Error(result.error ?? 'could not apply Empowered');
    return {};
  },
  async undo({ actor }) {
    await removeCondition(actor, 'empowered');
  },
};

registerPromptHandler('talent.ideal.empowered', empoweredHandler);

const ORDINAL_KEYS = /** @type {const} */ (['first', 'second', 'third', 'fourth']);

/**
 * One Ideal's descriptor.
 * @param {number} level 1 to 4
 * @returns {import('../../../rules/feature-descriptor.js').FeatureDescriptor}
 */
function idealFeature(level) {
  const ordinal = ORDINAL_KEYS[level - 1];
  return {
    id: `talent.${ordinal}-ideal`,
    group: 'radiant.core',
    match: idealTalentKeys(level).map((key) => matchFor(key)),
    defaultMode: 'prompt',
    hooks: {
      goalCompleted(ctx) {
        if (idealOfGoalItem(ctx.item) !== level) return;
        void ctx.prompt({
          title: t('SARGAS_CA.Talents.Ideal.Title', { name: ctx.actor.name, ordinal: t(`SARGAS_CA.Talents.Ideal.${ordinal}`) }),
          summary: t('SARGAS_CA.Talents.Ideal.Summary'),
          handler: 'talent.ideal.empowered',
          data: { level },
        });
      },
    },
  };
}

export const firstIdeal = idealFeature(1);
export const secondIdeal = idealFeature(2);
export const thirdIdeal = idealFeature(3);
export const fourthIdeal = idealFeature(4);

/* --- Second Ideal: a free Enhance --- */

/**
 * Enhance costs no Investiture once the Second Ideal is spoken, while the character has Investiture.
 * @type {import('../../../rules/feature-descriptor.js').FeatureDescriptor}
 */
export const freeEnhance = {
  id: 'talent.second-ideal-enhance',
  group: 'radiant.core',
  match: idealTalentKeys(2).map((key) => matchFor(key)),
  defaultMode: 'auto',
  consumptionMods(ctx) {
    if (ctx.item?.system?.id !== matchFor('action.enhance').id) return null;
    if (!hasSpoken(ctx.actor, IDEALS[1].level) || currentInvestiture(ctx.actor) < 1) return null;
    return { resource: 'inv', delta: -1, label: t('SARGAS_CA.Talents.Ideal.EnhanceLabel') };
  },
};
