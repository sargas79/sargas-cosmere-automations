// @ts-check
/**
 * Reading and changing stances on a real actor. The rules are in rules/stances.js; the feature builder is in
 * features/stances/framework.js. The active stance is the actor flag `flags.cosmere-rpg.mode.stance`.
 */
import { SYSTEM_ID } from '../constants.js';
import { END_STANCE_ID, STANCE_MODALITY, activeStanceId, escapeHtml } from '../rules/stances.js';

/** The id of the stance the actor is in, or null. @param {any} actor */
export function currentStanceId(actor) {
  return activeStanceId(actor?.getFlag?.(SYSTEM_ID, `mode.${STANCE_MODALITY}`));
}

/** Is the actor in this stance? @param {any} actor @param {string} stanceId */
export function isStanceActive(actor, stanceId) {
  return currentStanceId(actor) === stanceId;
}

/**
 * Every item the system ties to a stance: the talent and the action it grants share `system.id` and the modality.
 * @param {any} actor
 * @param {string} stanceId
 * @returns {any[]}
 */
export function stanceItems(actor, stanceId) {
  const items = Array.from(actor?.allItems ?? actor?.items ?? []);
  return items.filter((/** @type {any} */ item) => item?.system?.modality === STANCE_MODALITY && item?.system?.id === stanceId);
}

/**
 * The effects carried by the stance's own items (see rules/stances.js for why their disabled flag is not consulted).
 * @param {any} actor
 * @param {string} stanceId
 * @returns {import('../rules/stances.js').EffectLike[]}
 */
export function stanceItemEffects(actor, stanceId) {
  return stanceItems(actor, stanceId).flatMap((/** @type {any} */ item) => Array.from(item.effects ?? []));
}

/**
 * Is the actor in a combat that has started? Out of combat means a conversation, endeavor or other scene.
 * @param {any} actor
 */
export function inStartedCombat(actor) {
  for (const combat of game.combats ?? []) {
    if (!combat.started) continue;
    for (const combatant of combat.combatants ?? []) {
      if (combatant.actor === actor || (combatant.actor?.uuid && combatant.actor.uuid === actor?.uuid)) return true;
    }
  }
  return false;
}

/**
 * Ends the actor's stance the way the End Stance action does: the mode becomes the marker no item has, which turns
 * every stance effect off. (The system's `clearMode` does not turn them off.)
 * @param {any} actor
 */
export async function endStance(actor) {
  if (typeof actor?.setMode === 'function') await actor.setMode(STANCE_MODALITY, END_STANCE_ID);
  else await actor?.setFlag?.(SYSTEM_ID, `mode.${STANCE_MODALITY}`, END_STANCE_ID);
}

/**
 * Enters a stance by id (no action, no cost: what the system does once the action's cost is paid).
 * @param {any} actor
 * @param {string} stanceId
 */
export async function enterStance(actor, stanceId) {
  if (typeof actor?.setMode === 'function') await actor.setMode(STANCE_MODALITY, stanceId);
  else await actor?.setFlag?.(SYSTEM_ID, `mode.${STANCE_MODALITY}`, stanceId);
}

/**
 * Actors whose next stance entry is free of the Practiced Kata focus cost (the scene-start offer), until the time given.
 * @type {Map<string, number>}
 */
const freeEntries = new Map();

/** Marks the actor's next stance entry as free for a short while. @param {any} actor */
export function allowFreeEntry(actor) {
  if (actor?.uuid) freeEntries.set(actor.uuid, Date.now() + 5000);
}

/** Is a free entry pending for this actor? @param {any} actor */
export function hasFreeEntry(actor) {
  const until = freeEntries.get(actor?.uuid);
  if (until === undefined) return false;
  if (until < Date.now()) {
    freeEntries.delete(actor.uuid);
    return false;
  }
  return true;
}

/** Clears a free entry once it was used. @param {any} actor */
export function useFreeEntry(actor) {
  freeEntries.delete(actor?.uuid);
}

/**
 * Costs decided while a stance change was checked (`preModeActivateItem`), paid when it went through (`modeActivateItem`).
 * Both hooks run on the client that made the change, so a plain map is enough.
 * @type {Map<string, number>}
 */
const pendingCosts = new Map();

/** @param {any} actor @param {number} cost */
export function setPendingCost(actor, cost) {
  if (!actor?.uuid) return;
  if (cost > 0) pendingCosts.set(actor.uuid, cost);
  else pendingCosts.delete(actor.uuid);
}

/** Returns and forgets the cost waiting for this actor (0 when none). @param {any} actor */
export function takePendingCost(actor) {
  const cost = pendingCosts.get(actor?.uuid) ?? 0;
  pendingCosts.delete(actor?.uuid);
  return cost;
}

/**
 * Posts a short public note in chat, spoken by the actor.
 * @param {any} actor
 * @param {string} text Plain text (escaped here).
 */
export function postActorNote(actor, text) {
  return ChatMessage.create({ speaker: ChatMessage.getSpeaker({ actor }), content: `<p>${escapeHtml(text)}</p>` });
}

/**
 * Targets the token of an actor (for a reaction or test aimed at it), replacing the current targets.
 * @param {string} actorUuid
 * @returns {boolean} Whether a token was found.
 */
export function targetActor(actorUuid) {
  const actor = /** @type {any} */ (fromUuidSync(actorUuid, { strict: false }));
  const token = actor?.getActiveTokens?.()[0];
  if (!token) return false;
  token.setTarget(true, { releaseOthers: true, groupSelection: false });
  return true;
}
