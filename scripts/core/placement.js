// @ts-check
/**
 * Picking a spot on the canvas for a token to move to (Realmic Step): one click on a grid cell, checked against a range and for
 * another token standing there. Esc or a right click gives up.
 *
 *   const spot = await pickDestination(token, { range: 30, hint: 'Click where to appear' })   // { x, y } token position, or null
 */
import { destinationProblem } from '../rules/transportation.js';
import { error } from './log.js';

/**
 * @param {any} token The token that moves.
 * @param {{ range: number, hint: string }} options Range in scene units (feet) and the instruction shown while waiting.
 * @returns {Promise<{ x: number, y: number } | null>}
 */
export function pickDestination(token, { range, hint }) {
  return new Promise((resolve) => {
    if (!canvas?.stage || !token) {
      resolve(null);
      return;
    }
    ui.notifications.info(hint);
    /** @type {() => void} */
    let cleanup = () => {};
    /** @param {any} event */
    const onDown = (event) => {
      try {
        if (event.button !== undefined && event.button !== 0) {
          cleanup();
          resolve(null);
          return;
        }
        const local = event.getLocalPosition(canvas.stage);
        const snapped = canvas.grid.getSnappedPoint(local, { mode: CONST.GRID_SNAPPING_MODES.CENTER });
        const occupied = canvas.tokens.placeables.some((/** @type {any} */ other) => other.id !== token.id && other.bounds.contains(snapped.x, snapped.y));
        const distance = canvas.grid.measurePath([token.center, snapped]).distance;
        const problem = destinationProblem({ distance, range, occupied });
        if (problem !== 'ok') {
          ui.notifications.warn(game.i18n.format(`SARGAS_CA.Placement.${problem === 'far' ? 'TooFar' : 'Occupied'}`, { range }));
          return;
        }
        cleanup();
        resolve({ x: snapped.x - token.w / 2, y: snapped.y - token.h / 2 });
      } catch (err) {
        error('Could not read the clicked spot', err);
        cleanup();
        resolve(null);
      }
    };
    /** @param {KeyboardEvent} event */
    const onKey = (event) => {
      if (event.key !== 'Escape') return;
      event.stopPropagation();
      cleanup();
      resolve(null);
    };
    cleanup = () => {
      canvas.stage.off('pointerdown', onDown);
      window.removeEventListener('keydown', onKey, true);
    };
    canvas.stage.on('pointerdown', onDown);
    window.addEventListener('keydown', onKey, true);
  });
}
