// @ts-check
/**
 * Developer sample feature. It only registers when the client setting "Enable developer sample features" is on,
 * and it only reacts to an actor that owns an action (or talent) whose `system.id` is `sargas-dev-sample`, so it cannot
 * disturb a real game. Later milestones extend it so each core service can be exercised from the console and the chat.
 */
import { registerPromptHandler } from '../core/prompt.js';

/** The `system.id` that switches the sample on. Create an action item with this id on a test actor. */
export const DEV_SAMPLE_ID = 'sargas-dev-sample';

// A named handler, so the card works no matter which user's browser clicks it.
registerPromptHandler('dev.sample', {
  apply({ actor, data }) {
    ui.notifications.info(`Dev sample applied for ${actor?.name ?? '?'} (round ${data?.round ?? '-'}).`);
    return { appliedAt: Date.now() };
  },
  undo({ actor, undoData }) {
    ui.notifications.info(`Dev sample undone for ${actor?.name ?? '?'} (applied at ${undoData?.appliedAt ?? '-'}).`);
  },
});

/** @type {import('../rules/feature-descriptor.js').FeatureDescriptor} */
export const devSample = {
  id: 'dev.sample',
  group: 'dev',
  labelKey: 'SARGAS_CA.Features.dev.sample',
  match: { type: ['action', 'talent'], id: DEV_SAMPLE_ID },
  defaultMode: 'prompt',
  // Only react when the item that was used is the sample item itself.
  hookSubject: 'item',
  // Roll modifiers, one visible effect per kind of test so each path can be checked by eye:
  // a skill test gets +2, a test from an item without damage gets +1 and advantage,
  // an attack gets advantage and an Opportunity range of 19 and up.
  rollMods(ctx) {
    switch (ctx.context) {
      case 'Skill':
        return { bonus: 2 };
      case 'Item':
        return [{ bonus: 1 }, { advantage: true }];
      case 'Attack':
        return { advantage: true, opportunity: 1 };
      default:
        return null;
    }
  },
  // When an attack targets an actor with the sample item, the attacker takes -1.
  targetRollMods(ctx) {
    return ctx.isAttack ? { bonus: -1, label: 'Dev sample (target)' } : null;
  },
  hooks: {
    useItem(ctx) {
      const message = `Dev sample reacted to useItem for "${ctx.item.name}" on "${ctx.actor.name}" (mode: ${ctx.mode}).`;
      console.log('sargas-cosmere-automations |', message);
      return ctx.prompt({
        title: 'Dev sample',
        summary: `Pretend change for ${ctx.actor.name}. Apply, Skip and Undo only show notifications.`,
        handler: 'dev.sample',
        data: { round: game.combat?.round ?? null },
      });
    },
    // Timing hooks reach features too: this logs once per turn of an actor that owns the sample item.
    turnStart(ctx) {
      console.log('sargas-cosmere-automations | dev sample sees turnStart', ctx.actor.name, ctx.phase, 'round', ctx.round);
    },
    turnEnd(ctx) {
      console.log('sargas-cosmere-automations | dev sample sees turnEnd', ctx.actor.name, ctx.phase, 'round', ctx.round);
    },
  },
};
