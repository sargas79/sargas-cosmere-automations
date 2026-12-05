// @ts-check
/**
 * Spiritual Cohesion (Willshaper, Handbook chapter from p. 190). The four Ideals and the shared bond talents (Invested, Deepened Bond, Take Squire,
 * Wound Regeneration) are handled by features/radiant/core; Third Ideal and Fourth Ideal are manual (see the README).
 *
 * - Using the talent's action (once per scene) asks which allies to rally, up to the Ideal spoken. Each becomes Determined through the
 *   end of the scene and carries the marker `spiritual-cohesion` that points at the Willshaper.
 * - When a marked ally uses Determined to add an Opportunity (the `determinedUsed` hook), a prompt raises their Cognitive and Spiritual
 *   defense for the rest of the scene and spends the marker.
 */
import { alliesOf } from '../../../core/allies.js';
import { applyCondition, removeCondition } from '../../../core/conditions.js';
import { askPick } from '../../../core/dialogs.js';
import { applyEffect, removeEffects } from '../../../core/effects.js';
import { spokenIdeal } from '../../../core/ideals.js';
import { clearMarker, hasMarker, setMarker } from '../../../core/markers.js';
import { registerPromptHandler } from '../../../core/prompt.js';
import { refundUse, spendUse } from '../../../core/uses.js';
import { matchFor } from '../../../data/handbook-ids.js';
import { expiryAtSceneEnd } from '../../../rules/duration.js';
import { add } from '../../../rules/effect-changes.js';
import { hasItemId } from '../../../rules/envoy.js';
import { firstTime } from '../../../rules/stances.js';
import { COHESION_BONUS, COHESION_MARKER, COHESION_USE, cohesionTargets } from '../../../rules/willshaper.js';
import { t } from '../../talents/shared.js';

/** `system.id` of the talent's own action. */
const COHESION_ID = matchFor('talent.spiritual-cohesion').id;

/** Defense effect identity. */
const EFFECT = Object.freeze({ feature: 'talent.spiritual-cohesion', origin: 'spiritual-cohesion', key: 'defense' });

/** Results already answered. @type {Set<string>} */
const answered = new Set();

/** Prompt handler of `talent.spiritual-cohesion.rally`. */
export const rallyHandler = {
  async apply({ actor }) {
    const max = cohesionTargets(spokenIdeal(actor));
    const options = alliesOf(actor).map((ally) => ({ value: ally.uuid, label: ally.name }));
    if (options.length === 0) throw new Error(t('SARGAS_CA.Talents.SpiritualCohesion.NoOne'));
    const picked = await askPick({ title: t('SARGAS_CA.Talents.SpiritualCohesion.PickTitle'), label: t('SARGAS_CA.Talents.SpiritualCohesion.PickLabel'), options, max });
    if (!picked?.length) throw new Error(t('SARGAS_CA.Talents.SpiritualCohesion.Cancelled'));
    if (!(await spendUse(actor, COHESION_USE, { scope: 'scene' }))) throw new Error(t('SARGAS_CA.Talents.SpiritualCohesion.UsedThisScene', { name: actor.name }));
    /** @type {Array<{ uuid: string, added: boolean }>} */
    const rallied = [];
    for (const uuid of picked) {
      const ally = /** @type {any} */ (await fromUuid(uuid));
      if (!ally) continue;
      const had = !!ally.statuses?.has('determined');
      const result = await applyCondition(ally, 'determined', { untilSceneEnd: true });
      if (!result.ok) continue;
      await setMarker(ally, COHESION_MARKER, actor, { scope: 'scene' });
      rallied.push({ uuid, added: !had });
    }
    if (rallied.length === 0) {
      await refundUse(actor, COHESION_USE);
      throw new Error(t('SARGAS_CA.Talents.SpiritualCohesion.Cancelled'));
    }
    return { rallied };
  },
  async undo({ actor, undoData }) {
    for (const { uuid, added } of undoData?.rallied ?? []) {
      const ally = await fromUuid(uuid);
      if (!ally) continue;
      await clearMarker(ally, COHESION_MARKER, actor);
      if (added) await removeCondition(ally, 'determined');
    }
    await refundUse(actor, COHESION_USE);
  },
};

registerPromptHandler('talent.spiritual-cohesion.rally', rallyHandler);

/** Prompt handler of `talent.spiritual-cohesion.guard`. */
export const guardHandler = {
  async apply({ actor, data }) {
    const ally = await fromUuid(data.allyUuid);
    if (!ally) throw new Error('the ally is gone');
    const result = await applyEffect(ally, {
      ...EFFECT,
      name: t('SARGAS_CA.Talents.SpiritualCohesion.EffectName'),
      changes: [add('system.defenses.cog.bonus', COHESION_BONUS), add('system.defenses.spi.bonus', COHESION_BONUS)],
      expires: expiryAtSceneEnd(),
    });
    if (!result.ok) throw new Error(result.error ?? 'could not raise the defenses');
    await clearMarker(ally, COHESION_MARKER, actor);
    return { allyUuid: ally.uuid };
  },
  async undo({ actor, undoData }) {
    const ally = undoData?.allyUuid ? await fromUuid(undoData.allyUuid) : null;
    if (!ally) return;
    await removeEffects(ally, EFFECT);
    await setMarker(ally, COHESION_MARKER, actor, { scope: 'scene' });
  },
};

registerPromptHandler('talent.spiritual-cohesion.guard', guardHandler);

/** @type {import('../../../rules/feature-descriptor.js').FeatureDescriptor} */
export const spiritualCohesion = {
  id: 'talent.spiritual-cohesion',
  group: 'radiant.willshaper',
  match: matchFor('talent.spiritual-cohesion'),
  defaultMode: 'prompt',
  hooks: {
    useItem(ctx) {
      if (!hasItemId(ctx.item, [COHESION_ID])) return;
      void ctx.prompt({
        title: t('SARGAS_CA.Talents.SpiritualCohesion.Title', { name: ctx.actor.name }),
        summary: t('SARGAS_CA.Talents.SpiritualCohesion.Summary', { max: cohesionTargets(spokenIdeal(ctx.actor)) }),
        handler: 'talent.spiritual-cohesion.rally',
        data: {},
      });
    },
    determinedUsed(ctx) {
      if (!ctx.user || !hasMarker(ctx.user, COHESION_MARKER, ctx.actor)) return;
      if (!firstTime(answered, { messageId: ctx.message?.id, targetUuid: ctx.user.uuid, stanceId: 'spiritual-cohesion' })) return;
      void ctx.prompt({
        title: t('SARGAS_CA.Talents.SpiritualCohesion.GuardTitle', { name: ctx.actor.name, ally: ctx.user.name }),
        summary: t('SARGAS_CA.Talents.SpiritualCohesion.GuardSummary', { ally: ctx.user.name, bonus: COHESION_BONUS }),
        handler: 'talent.spiritual-cohesion.guard',
        data: { allyUuid: ctx.user.uuid },
      });
    },
  },
};
