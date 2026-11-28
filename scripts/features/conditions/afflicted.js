// @ts-check
/**
 * Afflicted (Handbook p. 293): at the end of the affected character's turn, each instance rolls its own damage.
 * Every instance is separate (own prompt card, own roll). Out-of-combat ticking is not automated.
 */
import { registerPromptHandler } from '../../core/prompt.js';
import { run as relayRun } from '../../core/relay.js';
import { afflictedInstances, restoredHealth } from '../../rules/afflicted.js';

const health = (/** @type {any} */ actor) => actor.system?.resources?.hea?.value ?? 0;

registerPromptHandler('condition.afflicted', {
  async apply({ actor, data }) {
    const roll = await new Roll(data.formula).evaluate();
    await roll.toMessage({ speaker: ChatMessage.getSpeaker({ actor }), flavor: game.i18n.format('SARGAS_CA.Conditions.Afflicted.Flavor', { type: data.damageType }) });
    const before = health(actor);
    const result = await relayRun('applyDamage', { actorUuid: actor.uuid, instances: [{ amount: Math.max(0, roll.total ?? 0), type: data.damageType }] });
    if (!result.ok) throw new Error(result.error ?? 'damage failed');
    return { restore: restoredHealth(before, health(actor)) };
  },
  async undo({ actor, undoData }) {
    if (!undoData?.restore) return;
    await relayRun('applyDamage', { actorUuid: actor.uuid, instances: [{ amount: undoData.restore, type: 'healing' }] });
  },
});

/** @type {import('../../rules/feature-descriptor.js').FeatureDescriptor} */
export const afflicted = {
  id: 'condition.afflicted',
  group: 'conditions',
  match: { status: 'afflicted' },
  defaultMode: 'prompt',
  hooks: {
    turnEnd(ctx) {
      for (const instance of afflictedInstances(ctx.matched)) {
        if (!instance.formula) {
          ui.notifications.warn(game.i18n.format('SARGAS_CA.Conditions.Afflicted.NoFormula', { name: ctx.actor.name }));
          continue;
        }
        void ctx.prompt({
          title: game.i18n.format('SARGAS_CA.Conditions.Afflicted.Title', { name: ctx.actor.name }),
          summary: game.i18n.format('SARGAS_CA.Conditions.Afflicted.Summary', { formula: instance.formula, type: instance.damageType }),
          handler: 'condition.afflicted',
          data: { formula: instance.formula, damageType: instance.damageType },
        });
      }
    },
  },
};
