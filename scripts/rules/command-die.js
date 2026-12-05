// @ts-check
/**
 * The Leader's command die as pure functions. No Foundry globals.
 *
 * A command die is a die a Leader gives to an ally (Decisive Command, Handbook p. 99): the ally may roll it on a test and add
 * it to a d20 roll. Its size starts at d4 and grows one step for each of three Leader talents, each of which also lets the
 * Leader use their own die on some skills. core/command-die.js does the Foundry side.
 */

/** The die sizes a command die grows through. */
export const DIE_LADDER = Object.freeze([4, 6, 8, 10, 12, 20]);

/** Size of a command die before any talent grows it. */
export const BASE_DIE = 4;

/** The marker kind (core/markers.js) an ally holds for each Leader who gave them a die. `data`: `{ size, at }`. */
export const COMMAND_DIE_MARKER = 'command-die';

/** Focus the Leader pays to roll their own die. */
export const OWN_DIE_COST = 1;

/**
 * The talents that grow the die by one size, and the skills each lets the Leader add their own die to.
 * @type {Readonly<Record<string, readonly string[]>>}
 */
export const OWN_DIE_TALENTS = Object.freeze({
  'talent.demonstrative-command': Object.freeze(['ath', 'agi', 'lea']),
  'talent.confident-command': Object.freeze(['inm', 'lea', 'prs']),
  'talent.shrewd-command': Object.freeze(['dec', 'ins', 'lea']),
});

/**
 * The size after a number of steps up the ladder (never past the largest).
 * @param {number} steps
 * @param {number} [base]
 */
export function stepSize(steps, base = BASE_DIE) {
  const start = Math.max(0, DIE_LADDER.indexOf(base));
  const index = Math.min(DIE_LADDER.length - 1, start + Math.max(0, Math.trunc(steps) || 0));
  return DIE_LADDER[index];
}

/** The roll formula of a die. @param {number} size */
export const dieFormula = (size) => `1d${size}`;

/** Is this a size a command die can have? @param {unknown} size */
export const isDieSize = (size) => typeof size === 'number' && DIE_LADDER.includes(size);

/**
 * The die an ally holds, read from a marker's data, or null for something unusable.
 * @param {unknown} data
 * @returns {{ size: number, at: number } | null}
 */
export function readHeldDie(data) {
  const d = /** @type {{ size?: unknown, at?: unknown } | null} */ (data);
  if (!d || typeof d !== 'object' || !isDieSize(d.size)) return null;
  return { size: /** @type {number} */ (d.size), at: typeof d.at === 'number' && Number.isFinite(d.at) ? d.at : 0 };
}

/**
 * Does a die given at `at` belong to a card made at `cardTime`? Only a test made after the die was given may use it; an older
 * card never shows the button.
 * @param {number | null | undefined} cardTime
 * @param {number} at
 */
export const dieAppliesToCard = (cardTime, at) => typeof cardTime === 'number' && cardTime >= at;

/** The card-flag key (below `commandDie`) of a held die or the Leader's own: letters, digits, dashes and underscores. @param {string} source */
export const dieKey = (source) => `d-${String(source).replace(/[^A-Za-z0-9_-]/g, '_')}`;

/**
 * Does a skill let the Leader add their own die, given the talents they have?
 * @param {string | null | undefined} skillId
 * @param {Iterable<string>} talents Handbook keys of the active command talents the Leader owns.
 */
export function ownDieAllowed(skillId, talents) {
  if (!skillId) return false;
  for (const key of talents) if (OWN_DIE_TALENTS[key]?.includes(skillId)) return true;
  return false;
}

/**
 * Checks a request to add a command die to a card before it is made.
 * @param {{ size?: unknown, id?: unknown, label?: unknown }} request
 * @param {Record<string, unknown> | null | undefined} applied Dice already on the card, by id.
 * @returns {string | null} A problem, or null.
 */
export function checkCommandDie(request, applied) {
  if (!isDieSize(request?.size)) return 'size must be one of d4 to d20';
  if (typeof request.id !== 'string' || !/^[A-Za-z0-9_-]{1,80}$/.test(request.id)) return 'id must be letters, digits, dashes or underscores';
  if (typeof request.label !== 'string' || request.label.length === 0 || request.label.length > 80) return 'label must be 1 to 80 characters';
  if (applied && Object.hasOwn(applied, request.id)) return 'this die was already added to the card';
  return null;
}
