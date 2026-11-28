// @ts-check
/**
 * Investigator specialty talents (Handbook pp. 77-78) that the module automates.
 *
 * - Watchful Eye: the Opportunist reroll button also appears on a willing ally's plot die within 20 feet; it uses the
 *   character's own once-per-round Opportunist.
 * - Get 'Em Talking: after a hit with its Deduction vs Spiritual test, offers to mark the target "motivation known" for the
 *   rest of the scene (an actor marker, core/markers.js).
 * - Sleuth's Instincts: advantage on cognitive tests against targets whose motivation is known.
 * - Close the Case: advantage (or disadvantage, when the motivation is not known) on its Deduction test.
 * - Gather Evidence: after a cognitive test against another character succeeds, offers Focused until the end of the
 *   character's next turn.
 *
 * Talents that need no code (Baleful, Quick Analysis) are listed in the README. Hardy is in hardy.js.
 */
import { matchFor } from '../../../data/handbook-ids.js';
import { registerPromptHandler } from '../../../core/prompt.js';
import { applyCondition } from '../../../core/conditions.js';
import { clearMarker, hasMarker, setMarker } from '../../../core/markers.js';
import { run as relayRun } from '../../../core/relay.js';
import { inStartedCombat } from '../../../core/stances.js';
import { WATCHFUL_EYE_RANGE } from '../../../rules/opportunist.js';
import { MOTIVATION_KNOWN, closeTheCaseMod, gathersEvidence, sleuthMod } from '../../../rules/investigator.js';
import { firstTime } from '../../../rules/stances.js';
import { opportunistContext, rerollAction } from './opportunist.js';
import { t } from '../shared.js';

/** Tests already answered, by talent, message and target. @type {Set<string>} */
const answered = new Set();

/** @param {any} ctx @param {string} talent */
const answerKey = (ctx, talent) => ({ messageId: ctx.message?.id, targetUuid: ctx.target?.uuid, stanceId: talent });

/* --- Watchful Eye --- */

export const watchfulEye = {
  id: 'talent.watchful-eye',
  group: 'talents.agent',
  match: matchFor('talent.watchful-eye'),
  defaultMode: 'auto',
  plotDieActions(/** @type {any} */ ctx) {
    if (opportunistContext(ctx) !== 'watchful-eye') return [];
    const name = ctx.roller?.name ?? '';
    return rerollAction(ctx, 'watchful-eye.reroll', t('SARGAS_CA.Talents.WatchfulEye.Button', { name }), t('SARGAS_CA.Talents.WatchfulEye.Confirm', { name, range: WATCHFUL_EYE_RANGE }));
  },
};

/* --- Get 'Em Talking --- */

registerPromptHandler('talent.get-em-talking.mark', {
  async apply({ actor, data }) {
    const target = await fromUuid(data.targetUuid);
    if (!target || !(await setMarker(actor, MOTIVATION_KNOWN, target, { scope: 'scene' }))) throw new Error('could not mark the target');
    return { targetUuid: data.targetUuid };
  },
  async undo({ actor, data }) {
    const target = await fromUuid(data.targetUuid);
    if (target) await clearMarker(actor, MOTIVATION_KNOWN, target);
  },
});

/** @type {import('../../../rules/feature-descriptor.js').FeatureDescriptor} */
export const getEmTalking = {
  id: 'talent.get-em-talking',
  group: 'talents.agent',
  match: matchFor('talent.get-em-talking'),
  defaultMode: 'prompt',
  hooks: {
    attackResolved(ctx) {
      if (ctx.outcome !== 'hit' || ctx.item?.system?.id !== 'get-em-talking' || !firstTime(answered, answerKey(ctx, 'get-em-talking'))) return;
      void ctx.prompt({
        title: t('SARGAS_CA.Talents.GetEmTalking.Title', { name: ctx.actor.name, target: ctx.target?.name ?? '' }),
        summary: t('SARGAS_CA.Talents.GetEmTalking.Summary'),
        handler: 'talent.get-em-talking.mark',
        data: { targetUuid: ctx.target?.uuid },
      });
    },
  },
};

/* --- Sleuth's Instincts and Close the Case --- */

/** Does this character know the target's motivation? @param {any} actor */
const knowsMotivation = (actor) => (/** @type {any} */ target) => hasMarker(actor, MOTIVATION_KNOWN, target);

/** @type {import('../../../rules/feature-descriptor.js').FeatureDescriptor} */
export const sleuthsInstincts = {
  id: 'talent.sleuths-instincts',
  group: 'talents.agent',
  match: matchFor('talent.sleuths-instincts'),
  defaultMode: 'auto',
  rollMods: (ctx) => sleuthMod(ctx, knowsMotivation(ctx.actor), t('SARGAS_CA.Talents.SleuthsInstincts.RollLabel')),
};

/** @type {import('../../../rules/feature-descriptor.js').FeatureDescriptor} */
export const closeTheCase = {
  id: 'talent.close-the-case',
  group: 'talents.agent',
  match: matchFor('talent.close-the-case'),
  defaultMode: 'auto',
  rollMods: (ctx) => (ctx.item?.system?.id === 'close-the-case' ? closeTheCaseMod(ctx, knowsMotivation(ctx.actor), t('SARGAS_CA.Talents.CloseTheCase.RollLabel')) : null),
};

/* --- Gather Evidence --- */

registerPromptHandler('talent.gather-evidence.focus', {
  async apply({ actor }) {
    if (!inStartedCombat(actor)) {
      ui.notifications.info(t('SARGAS_CA.Talents.GatherEvidence.NeedsCombat', { name: actor.name }));
      return {};
    }
    const result = await applyCondition(actor, 'focused', { untilEndOfNextTurn: true });
    if (!result.ok) throw new Error(result.error ?? 'could not apply Focused');
    return { effectId: result.id ?? null };
  },
  async undo({ actor, undoData }) {
    const effect = undoData?.effectId ? actor.effects.get(undoData.effectId) : null;
    if (effect) await relayRun('deleteEffect', { effectUuid: effect.uuid });
  },
});

/** @type {import('../../../rules/feature-descriptor.js').FeatureDescriptor} */
export const gatherEvidence = {
  id: 'talent.gather-evidence',
  group: 'talents.agent',
  match: matchFor('talent.gather-evidence'),
  defaultMode: 'prompt',
  hooks: {
    testResolved(ctx) {
      if (!gathersEvidence({ attributeId: ctx.attributeId, outcome: ctx.outcome, actorUuid: ctx.actor?.uuid, targetUuid: ctx.target?.uuid })) return;
      if (!firstTime(answered, { messageId: ctx.message?.id, targetUuid: '', stanceId: 'gather-evidence' })) return;
      void ctx.prompt({
        title: t('SARGAS_CA.Talents.GatherEvidence.Title', { name: ctx.actor.name }),
        summary: t('SARGAS_CA.Talents.GatherEvidence.Summary'),
        handler: 'talent.gather-evidence.focus',
        data: {},
      });
    },
  },
};
