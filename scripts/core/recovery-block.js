// @ts-check
/**
 * Decayform's Decaying Touch: a character who was touched does not regain the health or focus of their next recovery. The block is an actor
 * marker (core/markers.js) held by the touched character, naming the singer, which lasts until a recovery is refused or the scene ends.
 * The recovery features of this module (Recover, focus given by talents, Rallying Shout) call `consumeRecoveryBlock` before they restore anything.
 */
import { clearMarker, markedTargets, setMarker } from './markers.js';
import { postActorNote } from './stances.js';

export const RECOVERY_BLOCK = 'recovery-blocked';

/** Is a recovery of this character blocked right now? @param {any} actor */
export const isRecoveryBlocked = (actor) => markedTargets(actor, RECOVERY_BLOCK).length > 0;

/**
 * Blocks the next recovery of a character.
 * @param {any} target The character touched.
 * @param {any} by The singer who used Decaying Touch.
 */
export const blockRecovery = (target, by) => setMarker(target, RECOVERY_BLOCK, by, { scope: 'scene' });

/** Lifts a block (an undone use). @param {any} target @param {any} by */
export const liftRecoveryBlock = (target, by) => clearMarker(target, RECOVERY_BLOCK, by);

/**
 * Uses up the block, when there is one, and says so in chat. A recovery that gets `true` back must restore nothing.
 * @param {any} actor
 * @returns {Promise<boolean>}
 */
export async function consumeRecoveryBlock(actor) {
  const holders = markedTargets(actor, RECOVERY_BLOCK);
  if (!holders.length) return false;
  for (const uuid of holders) await clearMarker(actor, RECOVERY_BLOCK, { uuid });
  await postActorNote(actor, game.i18n.format('SARGAS_CA.Singer.RecoveryBlocked', { name: actor.name }));
  return true;
}
