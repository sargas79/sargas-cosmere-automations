// @ts-check
/**
 * Reset per-scene uses at scene end: every actor of the combat (or of the scene, for "End scene" without a combat) gets
 * back the uses of items that recharge per scene, so Recover can be used again. Switch the feature to Off to stop it.
 */
import { resetPerSceneUses } from '../../core/scene-uses.js';
import { isActiveGM } from '../../core/env.js';

/** @type {import('../../rules/feature-descriptor.js').FeatureDescriptor} */
export const resetUses = {
  id: 'recover.reset-uses',
  group: 'recover',
  defaultMode: 'auto',
  hooks: {
    sceneEnd(ctx) {
      // The scene end hook only fires on the active GM; the check keeps a stray caller from writing items as a player.
      if (!isActiveGM()) return;
      void resetPerSceneUses(ctx.actor).then((count) => {
        if (count > 0) ui.notifications.info(game.i18n.format('SARGAS_CA.SceneUses.ResetActor', { items: count, name: ctx.actor.name }));
      });
    },
  },
};
