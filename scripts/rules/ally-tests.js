// @ts-check
/**
 * Ally-test triggers as pure functions. No Foundry globals.
 *
 * Talents such as Sound Advice react to a test another character just rolled. core/ally-tests.js reads every d20 chat card,
 * asks these functions what happened, and fires the `allyTest` hook so a feature can add a button to the card.
 */
import { testOutcome } from './determined.js';

/** @typedef {'failure' | 'success' | 'unknown'} CardOutcome */

/** Flag key (below the module scope) that remembers which card buttons were already used. */
export const USED_FLAG = 'allyActions';

/**
 * Is this chat card a d20 test? An action or skill card with a total.
 * @param {{ type?: string | null, d20Total: number | null }} facts
 */
export const isTestCard = ({ type, d20Total }) => (type === 'skill' || type === 'action') && d20Total !== null && Number.isFinite(d20Total);

/**
 * What the card shows. The system has no difficulty, so only a test with targets can be judged (see rules/determined.js);
 * everything else is `unknown` and the player decides.
 * @param {{ total: number, targets?: any[] | null }} test
 * @returns {CardOutcome}
 */
export const cardOutcome = ({ total, targets }) => testOutcome({ total, targets });

/**
 * Should a "the test failed" helper offer a button? Anything that did not certainly succeed.
 * @param {CardOutcome} outcome
 */
export const mayHaveFailed = (outcome) => outcome !== 'success';

/**
 * The flag key of one button for one helper. Flag keys allow letters, digits, dashes and underscores only.
 * @param {string} actorUuid
 * @param {string} id
 */
export const buttonKey = (actorUuid, id) => `${id}-${String(actorUuid).replace(/[^A-Za-z0-9_-]/g, '_')}`;

/**
 * Was this button already used on the card?
 * @param {unknown} used The card's stored map.
 * @param {string} key
 */
export const isUsed = (used, key) => !!used && typeof used === 'object' && /** @type {Record<string, unknown>} */ (used)[key] === true;
