// @ts-check
/**
 * The Brace marker: set on a character when they use the Brace action, gone when their next turn starts (the markers
 * service sweeps `turnStart` expiries). Outside a started combat there is no next turn, so it lasts until the scene ends.
 * Talents that care whether a character is Bracing (Defensive Position, Formation Drills) ask `isBracing`.
 *
 * The marker is a self-marker: the holder and the target are the same actor.
 */
import { clearMarker, hasMarker, setMarker } from './markers.js';
import { nextTurnStartExpiry } from './timing.js';

/** The marker kind. */
export const BRACE_MARKER = 'brace';

/** Is the character Bracing right now? @param {any} actor */
export const isBracing = (actor) => !!actor?.uuid && hasMarker(actor, BRACE_MARKER, actor);

/**
 * Marks the character as Bracing until the start of their next turn.
 * @param {any} actor
 * @returns {Promise<boolean>}
 */
export function startBrace(actor) {
  const expires = nextTurnStartExpiry(actor);
  return setMarker(actor, BRACE_MARKER, actor, expires ? { scope: 'duration', expires } : { scope: 'scene' });
}

/** Ends the Brace early. @param {any} actor */
export const endBrace = (actor) => clearMarker(actor, BRACE_MARKER, actor);
