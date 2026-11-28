// @ts-check
/** Pure logic for condition cards (notices and one-shot buttons such as "Stand up"). */

/**
 * Who sees a card: the actor's online owners and every online GM.
 * @param {{ ownerIds: string[], gmIds: string[], onlineIds: string[] }} input
 * @returns {string[]}
 */
export function cardRecipients({ ownerIds, gmIds, onlineIds }) {
  const online = new Set(onlineIds);
  return [...new Set([...ownerIds, ...gmIds])].filter((id) => online.has(id));
}

/**
 * Whether a user may press a button: a GM, or an owner of the actor.
 * @param {{ isGM: boolean, isOwner: boolean }} viewer
 */
export const canUseCard = ({ isGM, isOwner }) => isGM || isOwner;

/**
 * Whether buttons show: only on an open card, and only to someone who may use them.
 * @param {{ status: string, buttons?: unknown[] }} state
 * @param {{ isGM: boolean, isOwner: boolean }} viewer
 */
export const showsButtons = (state, viewer) => state.status === 'open' && (state.buttons?.length ?? 0) > 0 && canUseCard(viewer);
