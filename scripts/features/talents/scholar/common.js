// @ts-check
/** Helpers the Scholar talents share. */
import { SYSTEM_ID } from '../../../constants.js';

export { skillRank, targetedActors } from '../shared.js';

/** The d20 roll of a chat message. @param {any} message */
export const d20Of = (message) => message?.d20Rolls?.[0] ?? Array.from(message?.rolls ?? []).find((/** @type {any} */ roll) => roll?.terms?.[0]?.faces === 20);

/**
 * What a d20 card tested: the skill and attribute, and whether it was an attack.
 * @param {any} message
 * @returns {{ skillId: string | null, attributeId: string | null, isAttack: boolean, isTest: boolean }}
 */
export function testFacts(message) {
  const d20 = d20Of(message);
  const type = message?.getFlag?.(SYSTEM_ID, 'message.type');
  const skill = d20?.data?.skill ?? d20?.options?.data?.skill ?? {};
  return {
    skillId: skill.id ?? null,
    attributeId: skill.attribute ?? null,
    isAttack: !!message?.damageRolls?.length,
    isTest: (type === 'skill' || type === 'action') && typeof d20?.total === 'number',
  };
}

/** Did the current user make this chat message? @param {any} message */
export const isMine = (message) => message?.isAuthor === true || (!!message?.author?.id && message.author.id === game.user?.id);

/** A skill's modifier on an actor. @param {any} actor @param {string | null | undefined} skillId */
export const skillMod = (actor, skillId) => (skillId ? Math.trunc(Number(actor?.system?.skills?.[skillId]?.mod?.value ?? 0)) || 0 : 0);
