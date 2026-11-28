// @ts-check
/**
 * Developer sample feature. It only registers when the client setting "Enable developer sample features" is on,
 * and it only reacts to an actor that owns an action (or talent) whose `system.id` is `sargas-dev-sample`, so it cannot
 * disturb a real game. Later milestones extend it so each core service can be exercised from the console and the chat.
 */

/** The `system.id` that switches the sample on. Create an action item with this id on a test actor. */
export const DEV_SAMPLE_ID = 'sargas-dev-sample';

/** @type {import('../rules/feature-descriptor.js').FeatureDescriptor} */
export const devSample = {
  id: 'dev.sample',
  group: 'dev',
  labelKey: 'SARGAS_CA.Features.dev.sample',
  match: { type: ['action', 'talent'], id: DEV_SAMPLE_ID },
  defaultMode: 'auto',
  // Only react when the item that was used is the sample item itself.
  hookSubject: 'item',
  hooks: {
    useItem(ctx) {
      const message = `Dev sample reacted to useItem for "${ctx.item.name}" on "${ctx.actor.name}" (mode: ${ctx.mode}).`;
      console.log('sargas-cosmere-automations |', message);
      ui.notifications.info(message);
    },
  },
};
