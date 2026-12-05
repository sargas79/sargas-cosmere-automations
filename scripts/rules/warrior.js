// @ts-check
/**
 * Warrior talent rules as pure functions. No Foundry globals.
 */

/** The system's id of the Brace action. */
export const BRACE_ID = 'brace';

/**
 * Is this item the Brace action?
 * @param {{ system?: { id?: string } } | null | undefined} item
 */
export const isBraceAction = (item) => item?.system?.id === BRACE_ID;
