// @ts-check
/**
 * Empowered (Handbook p. 293): advantage on all tests; Investiture refills to its maximum at the start of each of the
 * character's turns (left to sargas-cosmere-infusion when that module is active); removed at the end of the scene.
 */
import { COMPAT } from '../../constants.js';
import { registerPromptHandler } from '../../core/prompt.js';
import { run as relayRun } from '../../core/relay.js';
import { applyCondition, removeCondition } from '../../core/conditions.js';
import { isModuleActive } from '../../core/env.js';
import { refillTarget } from '../../rules/empowered.js';

const INV_PATH = 'system.resources.inv.value';

registerPromptHandler('condition.empowered.refill', {
  async apply({ actor }) {
    const inv = actor.system.resources.inv;
    const target = refillTarget({ value: inv.value, max: inv.max?.value });
    if (target === null) return { previous: null };
    const result = await relayRun('updateActor', { actorUuid: actor.uuid, changes: { [INV_PATH]: target } });
    if (!result.ok) throw new Error(result.error ?? 'update failed');
    return { previous: inv.value };
  },
  async undo({ actor, undoData }) {
    if (typeof undoData?.previous === 'number') await relayRun('updateActor', { actorUuid: actor.uuid, changes: { [INV_PATH]: undoData.previous } });
  },
});

registerPromptHandler('condition.empowered.end', {
  async apply({ actor }) {
    await removeCondition(actor, 'empowered');
  },
  async undo({ actor }) {
    await applyCondition(actor, 'empowered');
  },
});

/** @type {import('../../rules/feature-descriptor.js').FeatureDescriptor} */
export const empowered = {
  id: 'condition.empowered',
  group: 'conditions',
  match: { status: 'empowered' },
  defaultMode: 'auto',
  rollMods: () => ({ advantage: true }),
  hooks: {
    turnStart(ctx) {
      if (isModuleActive(COMPAT.infusionId)) return;
      const inv = ctx.actor.system?.resources?.inv;
      if (refillTarget({ value: inv?.value, max: inv?.max?.value }) === null) return;
      void ctx.prompt({
        title: game.i18n.format('SARGAS_CA.Conditions.Empowered.RefillTitle', { name: ctx.actor.name }),
        summary: game.i18n.localize('SARGAS_CA.Conditions.Empowered.RefillSummary'),
        handler: 'condition.empowered.refill',
        data: {},
      });
    },
    sceneEnd(ctx) {
      void ctx.prompt({
        title: game.i18n.format('SARGAS_CA.Conditions.Empowered.EndTitle', { name: ctx.actor.name }),
        summary: game.i18n.localize('SARGAS_CA.Conditions.Empowered.EndSummary'),
        handler: 'condition.empowered.end',
        data: {},
      });
    },
  },
};
