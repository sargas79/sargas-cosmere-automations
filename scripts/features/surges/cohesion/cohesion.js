// @ts-check
/**
 * Cohesion talents (Handbook pp. 217-218) that the module automates. The surge action itself is rolled by the Handbook and
 * sargas-cosmere-infusion tracks any infusion it creates; Through the Stone and Tunneling are infusion features, and Flowing Earth,
 * Memories of Stone, Stone Spear, True Stoneshaping and Unbound Cohesion are manual (see the README). Sinkhole tests the Cognitive
 * defense (it is in the list of rules/attack-outcome.js). The Investiture it costs is taken by the Handbook action's own consume dialog.
 *
 * - Sinkhole: on a success against a target, offers Immobilized. It has no timer: the ground holds the target until they are freed, so
 *   the condition is removed by hand.
 */
import { applyCondition, removeCondition } from '../../../core/conditions.js';
import { registerPromptHandler } from '../../../core/prompt.js';
import { matchFor } from '../../../data/handbook-ids.js';
import { firstTime } from '../../../rules/stances.js';
import { answerKey, isTalentItem, t } from '../../talents/warrior/common.js';

/** Results already answered. @type {Set<string>} */
const answered = new Set();

/** Prompt handler of `talent.chs.sinkhole.apply`. */
export const sinkholeHandler = {
  async apply({ data }) {
    const target = await fromUuid(data.targetUuid);
    if (!target) throw new Error('the target is gone');
    const had = !!target.statuses?.has('immobilized');
    const result = await applyCondition(target, 'immobilized', {});
    if (!result.ok) throw new Error(result.error ?? 'could not apply Immobilized');
    return { targetUuid: target.uuid, added: had ? [] : ['immobilized'] };
  },
  async undo({ undoData }) {
    const target = undoData?.targetUuid ? await fromUuid(undoData.targetUuid) : null;
    if (target) for (const status of undoData.added ?? []) await removeCondition(target, status);
  },
};

registerPromptHandler('talent.chs.sinkhole.apply', sinkholeHandler);

/** @type {import('../../../rules/feature-descriptor.js').FeatureDescriptor} */
export const sinkhole = {
  id: 'talent.chs.sinkhole',
  group: 'surges.cohesion',
  match: matchFor('talent.chs.sinkhole'),
  defaultMode: 'prompt',
  hooks: {
    testResolved(ctx) {
      if (ctx.outcome !== 'hit' || !isTalentItem(ctx.item, 'talent.chs.sinkhole') || !ctx.target?.uuid) return;
      if (!firstTime(answered, answerKey(ctx, 'sinkhole', true))) return;
      void ctx.prompt({
        title: t('SARGAS_CA.Talents.Sinkhole.Title', { name: ctx.actor.name, target: ctx.target.name }),
        summary: t('SARGAS_CA.Talents.Sinkhole.Summary', { target: ctx.target.name }),
        handler: 'talent.chs.sinkhole.apply',
        data: { targetUuid: ctx.target.uuid },
      });
    },
  },
};
