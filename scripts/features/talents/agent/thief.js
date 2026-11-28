// @ts-check
/**
 * Thief specialty talents (Handbook pp. 80-81) that the module automates.
 *
 * - Cheap Shot: after a hit with its Thievery vs Cognitive attack, offers Stunned on the target until the end of their next
 *   turn (the duration comes from the conditions service, core/conditions.js). Stealing an item is left to the table.
 * - Double Down: after an Opportunist reroll, a second reroll button. The result must be kept, and a complication on it costs
 *   the character 2 focus (down to 0).
 * - Surefooted: movement +10 feet (a managed effect). Reducing falling and terrain damage stays manual.
 *
 * Fast Talker, Risky Behavior, Shadow Step, Trickster's Hand and Underworld Contacts are manual (see the README).
 * Surefooted is shared by other specialties; later milestones only verify it.
 */
import { matchFor } from '../../../data/handbook-ids.js';
import { registerPromptHandler } from '../../../core/prompt.js';
import { applyCondition } from '../../../core/conditions.js';
import { loseFocus } from '../../../core/focus.js';
import { run as relayRun } from '../../../core/relay.js';
import { inStartedCombat } from '../../../core/stances.js';
import { add } from '../../../rules/effect-changes.js';
import { PATHS } from '../../../rules/paths.js';
import { canDoubleDown, DOUBLE_DOWN_PENALTY, SUREFOOTED_BONUS } from '../../../rules/thief.js';
import { faceKind } from '../../../rules/plot-die.js';
import { firstTime } from '../../../rules/stances.js';
import { dropProvidedChanges, t } from '../shared.js';

/* --- Cheap Shot --- */

/** Hits already offered Stunned, by message and target. @type {Set<string>} */
const offered = new Set();

registerPromptHandler('talent.cheap-shot.stun', {
  async apply({ actor, data }) {
    const target = await fromUuid(data.targetUuid);
    if (!target) throw new Error('the target is gone');
    if (!inStartedCombat(target)) {
      ui.notifications.info(t('SARGAS_CA.Talents.CheapShot.NeedsCombat', { name: target.name }));
      return {};
    }
    const result = await applyCondition(target, 'stunned', { untilEndOfNextTurn: true });
    if (!result.ok) throw new Error(result.error ?? `could not stun ${actor.name}'s target`);
    return { effectId: result.id ?? null };
  },
  async undo({ data, undoData }) {
    const target = await fromUuid(data.targetUuid);
    const effect = undoData?.effectId ? target?.effects?.get(undoData.effectId) : null;
    if (effect) await relayRun('deleteEffect', { effectUuid: effect.uuid });
  },
});

/** @type {import('../../../rules/feature-descriptor.js').FeatureDescriptor} */
export const cheapShot = {
  id: 'talent.cheap-shot',
  group: 'talents.agent',
  match: matchFor('talent.cheap-shot'),
  defaultMode: 'prompt',
  hooks: {
    attackResolved(ctx) {
      if (ctx.outcome !== 'hit' || ctx.item?.system?.id !== 'cheap-shot' || !firstTime(offered, { messageId: ctx.message?.id, targetUuid: ctx.target?.uuid, stanceId: 'cheap-shot' })) return;
      void ctx.prompt({
        title: t('SARGAS_CA.Talents.CheapShot.Title', { name: ctx.actor.name, target: ctx.target?.name ?? '' }),
        summary: t('SARGAS_CA.Talents.CheapShot.Summary', { target: ctx.target?.name ?? '' }),
        handler: 'talent.cheap-shot.stun',
        data: { targetUuid: ctx.target?.uuid },
      });
    },
  },
};

/* --- Double Down --- */

/** @type {import('../../../rules/feature-descriptor.js').FeatureDescriptor} */
export const doubleDown = {
  id: 'talent.double-down',
  group: 'talents.agent',
  match: matchFor('talent.double-down'),
  defaultMode: 'prompt',
  plotDieActions(ctx) {
    if (!canDoubleDown(ctx.state, ctx.actor.uuid)) return [];
    const actor = ctx.actor;
    const label = t('SARGAS_CA.Talents.DoubleDown.Button');
    return {
      id: 'double-down.reroll',
      label,
      icon: 'fa-solid fa-dice',
      confirm: ctx.mode === 'prompt' ? { title: label, text: t('SARGAS_CA.Talents.DoubleDown.Confirm', { penalty: DOUBLE_DOWN_PENALTY }) } : undefined,
      async run(/** @type {any} */ handle) {
        const { to } = await handle.reroll({ by: actor.uuid });
        if (faceKind(to) !== 'complication') return;
        const lost = await loseFocus(actor, DOUBLE_DOWN_PENALTY);
        ui.notifications.info(t('SARGAS_CA.Talents.DoubleDown.Lost', { name: actor.name, lost }));
      },
    };
  },
};

/* --- Surefooted --- */

/** @type {import('../../../rules/feature-descriptor.js').FeatureDescriptor} */
export const surefooted = {
  id: 'talent.surefooted',
  group: 'talents.agent',
  match: matchFor('talent.surefooted'),
  defaultMode: 'auto',
  effects: (ctx) => dropProvidedChanges(ctx, [{ key: 'movement', name: t('SARGAS_CA.Talents.Surefooted.EffectName'), changes: [add(PATHS.movementRateBonus('walk'), SUREFOOTED_BONUS)] }]),
};
