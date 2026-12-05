// @ts-check
/**
 * Exhausted (Handbook p. 294): the penalty is the system's stack count on the Exhausted status (unless a feature makes the character ignore it, core/condition-ignore.js). It applies to every
 * test through the roll pipeline (which also keeps results from going below 0). After a long rest the penalty drops
 * by one and the status ends at 0. A new instance adds to the stacks: `api.conditions.apply(actor, 'exhausted', { data: { penalty: 2 } })`.
 */
import { registerPromptHandler } from '../../core/prompt.js';
import { adjustStatusStacks } from '../../core/effects.js';
import { ignoresCondition } from '../../core/condition-ignore.js';
import { exhaustedMod, totalStacks } from '../../rules/condition-rolls.js';

registerPromptHandler('condition.exhausted.rest', {
  async apply({ actor }) {
    const result = await adjustStatusStacks(actor, 'exhausted', -1);
    if (!result.ok) throw new Error(result.error ?? 'could not reduce Exhausted');
    return { reduced: result.action !== 'none' };
  },
  async undo({ actor, undoData }) {
    if (undoData?.reduced) await adjustStatusStacks(actor, 'exhausted', 1);
  },
});

/** @type {import('../../rules/feature-descriptor.js').FeatureDescriptor} */
export const exhausted = {
  id: 'condition.exhausted',
  group: 'conditions',
  match: { status: 'exhausted' },
  defaultMode: 'auto',
  rollMods: (ctx) => (ignoresCondition(ctx.actor, 'exhausted') ? null : exhaustedMod(totalStacks(ctx.matched), game.i18n.localize('SARGAS_CA.Conditions.Exhausted.RollLabel'))),
  hooks: {
    rest(ctx) {
      if (ctx.restType !== 'long') return;
      void ctx.prompt({
        title: game.i18n.format('SARGAS_CA.Conditions.Exhausted.RestTitle', { name: ctx.actor.name }),
        summary: game.i18n.localize('SARGAS_CA.Conditions.Exhausted.RestSummary'),
        handler: 'condition.exhausted.rest',
        data: {},
      });
    },
  },
};
