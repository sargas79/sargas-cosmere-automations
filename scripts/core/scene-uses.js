// @ts-check
/**
 * Per-scene uses. The system's items can recharge "per scene" but nothing ever does it, so Recover (one use per
 * scene) stays spent. `resetPerSceneUses` refills them; the `recover.reset-uses` feature calls it for every actor at
 * scene end, and a GM tool button calls it for the selected tokens.
 *
 * Items are updated directly, so this runs on a GM client only (the scene end hook fires there; the button is GM only).
 */
import { perSceneRefill } from '../rules/scene-uses.js';
import { error } from './log.js';

/**
 * Refills the per-scene uses of one actor's items.
 * @param {any} actor
 * @returns {Promise<number>} How many items were refilled.
 */
export async function resetPerSceneUses(actor) {
  let refilled = 0;
  for (const item of Array.from(actor?.allItems ?? actor?.items ?? [])) {
    const changes = perSceneRefill(/** @type {any} */ (item).system);
    if (Object.keys(changes).length === 0) continue;
    try {
      await /** @type {any} */ (item).update(changes);
      refilled++;
    } catch (err) {
      error(`Could not reset the uses of ${/** @type {any} */ (item).name}`, err);
    }
  }
  return refilled;
}

/** Resets the uses of the actors of the selected tokens (GM button). */
export async function resetSelectedTokens() {
  if (!game.user.isGM) {
    ui.notifications.warn('SARGAS_CA.SceneUses.GMOnly', { localize: true });
    return;
  }
  const actors = [...new Set(Array.from(canvas?.tokens?.controlled ?? []).map((/** @type {any} */ token) => token.actor).filter(Boolean))];
  if (actors.length === 0) {
    ui.notifications.warn('SARGAS_CA.SceneUses.NoneSelected', { localize: true });
    return;
  }
  let refilled = 0;
  for (const actor of actors) refilled += await resetPerSceneUses(actor);
  ui.notifications.info(game.i18n.format('SARGAS_CA.SceneUses.ResetSelected', { items: refilled, actors: actors.length }));
}

/** Adds the "Reset per-scene uses" button to the token controls. Call once from the `init` hook. */
export function initSceneUses() {
  Hooks.on('getSceneControlButtons', (/** @type {any} */ controls) => {
    if (!game.user.isGM) return;
    const group = controls.tokens;
    if (!group?.tools) return;
    group.tools.sargasResetUses = {
      name: 'sargasResetUses',
      title: 'SARGAS_CA.SceneUses.Button',
      icon: 'fa-solid fa-arrow-rotate-left',
      order: 101,
      button: true,
      visible: true,
      onChange: () => void resetSelectedTokens(),
    };
  });
}
