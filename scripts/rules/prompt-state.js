// @ts-check
/**
 * Pure logic for prompt cards: who receives one, who may click it, and how its state moves.
 * No Foundry globals.
 */

/** @typedef {'pending' | 'applied' | 'skipped' | 'undone' | 'failed'} PromptStatus */
/** @typedef {'apply' | 'skip' | 'undo'} PromptAction */

/**
 * Who gets the prompt: the owning player who is online, else the GM. With "send all prompts to the GM" on, the GM.
 * @param {Object} input
 * @param {string[]} input.ownerIds Non-GM users who own the actor.
 * @param {string[]} input.onlineIds Users who are connected.
 * @param {string[]} input.gmIds GM users who are connected.
 * @param {string | null} [input.activeGmId] The active GM, preferred among GMs.
 * @param {boolean} [input.sendAllToGM]
 * @param {string | null} [input.preferUserId] The user who triggered the feature; wins among several online owners.
 * @returns {string | null} A user id, or null when nobody can answer.
 */
export function resolveRecipient({ ownerIds, onlineIds, gmIds, activeGmId = null, sendAllToGM = false, preferUserId = null }) {
  const gm = activeGmId && gmIds.includes(activeGmId) ? activeGmId : (gmIds[0] ?? null);
  if (sendAllToGM) return gm;
  const online = new Set(onlineIds);
  const owners = ownerIds.filter((id) => online.has(id));
  if (preferUserId && owners.includes(preferUserId)) return preferUserId;
  if (owners.length) return [...owners].sort()[0];
  return gm;
}

/**
 * Whether a user may press a button on the card: the recipient, or any GM.
 * @param {{ userId: string, recipientId: string | null, isGM: boolean }} input
 */
export function canAct({ userId, recipientId, isGM }) {
  return isGM || (!!recipientId && userId === recipientId);
}

/**
 * The status after an action, or null when the action is not allowed in the current status.
 * Apply and Skip only work on a pending card; Undo only on an applied card that offers it.
 * @param {PromptStatus} status
 * @param {PromptAction} action
 * @param {boolean} hasUndo
 * @returns {PromptStatus | null}
 */
export function nextStatus(status, action, hasUndo) {
  if (status === 'pending' && action === 'apply') return 'applied';
  if (status === 'pending' && action === 'skip') return 'skipped';
  if (status === 'applied' && action === 'undo' && hasUndo) return 'undone';
  return null;
}

/**
 * What the card shows, derived from its stored state.
 * @param {{ status: PromptStatus, hasUndo: boolean, recipientId: string | null }} state
 * @param {{ userId: string, isGM: boolean }} viewer
 */
export function viewOf(state, viewer) {
  const allowed = canAct({ userId: viewer.userId, recipientId: state.recipientId, isGM: viewer.isGM });
  return {
    showButtons: state.status === 'pending' && allowed,
    showWaiting: state.status === 'pending' && !allowed,
    showUndo: state.status === 'applied' && state.hasUndo && allowed,
  };
}

/** Values that can be stored in a flag and sent through a socket. @param {unknown} value */
export function isJsonSafe(value) {
  if (value === undefined) return false;
  try {
    return JSON.stringify(value) !== undefined;
  } catch {
    return false;
  }
}
