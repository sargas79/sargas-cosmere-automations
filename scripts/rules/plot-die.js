// @ts-check
/**
 * The plot die as pure functions. No Foundry globals.
 *
 * How cosmere-rpg 3.1.2 models it (`dice/plot-die.ts`): a d6 whose faces 1 and 2 are complications (they also add 2 and
 * 4 to the test total), faces 3 and 4 are blank and faces 5 and 6 are opportunities. A result is stored as
 * `{ result, active, count, failure?, success? }`; with advantage or disadvantage on the plot die the term holds two
 * results and one of them is discarded. Changing a die means rewriting its active result and the term's total.
 */

/** @typedef {'complication' | 'blank' | 'opportunity'} FaceKind */
/** @typedef {{ result: number, active?: boolean, discarded?: boolean, count?: number, failure?: boolean, success?: boolean, [key: string]: unknown }} DieResult */

export const FACES = 6;

/** @param {number} face @returns {FaceKind} */
export function faceKind(face) {
  if (face <= 2) return 'complication';
  return face >= 5 ? 'opportunity' : 'blank';
}

/** A random face from a uniform number in [0, 1). @param {number} uniform */
export function faceFromUniform(uniform) {
  return Math.min(FACES, Math.max(1, Math.floor(uniform * FACES) + 1));
}

/**
 * The result object the system stores for a face.
 * @param {number} face 1 to 6
 * @returns {DieResult}
 */
export function resultForFace(face) {
  if (!Number.isInteger(face) || face < 1 || face > FACES) throw new RangeError(`Plot die face out of range: ${face}`);
  if (face <= 2) return { result: face, active: true, failure: true, count: face * 2 };
  return face >= 5 ? { result: face, active: true, success: true, count: 0 } : { result: face, active: true, count: 0 };
}

/**
 * The face Sure Outcome sets, or null when it has nothing to improve. A complication becomes a blank face (a 4) and a
 * blank face becomes an opportunity; an opportunity stays as it is. (The Handbook's symbols did not survive the text
 * this was read from, so this is the cautious reading: the new result is never worse than the one it replaces.)
 * @param {number} face
 * @returns {number | null}
 */
export function sureOutcomeFace(face) {
  switch (faceKind(face)) {
    case 'complication':
      return 4;
    case 'blank':
      return 5;
    default:
      return null;
  }
}

/** The result that counts (not discarded, not inactive). @param {DieResult[] | undefined} results @returns {DieResult | undefined} */
export function activeResult(results) {
  return (results ?? []).find((r) => !r.discarded && r.active !== false);
}

/** What a die term adds to the roll total. @param {DieResult[]} results */
export function termTotal(results) {
  let total = 0;
  for (const r of results) {
    if (!r.active) continue;
    total += r.count !== undefined ? r.count : r.result;
  }
  return total;
}

/**
 * Sets the active result of a plot die term to a face, in place, and keeps the cached total in step.
 * @param {{ results: DieResult[], _total?: number }} term A plot die term (or any object shaped like one).
 * @param {number} face
 * @returns {{ from: number, to: number } | null} Null when the term has no active result.
 */
export function setActiveFace(term, face) {
  const current = activeResult(term.results);
  if (!current) return null;
  const from = current.result;
  delete current.failure;
  delete current.success;
  Object.assign(current, resultForFace(face), { discarded: false });
  if ('_total' in term) term._total = termTotal(term.results);
  return { from, to: face };
}

/**
 * What was already done to one plot die on a card (stored on the message).
 * @typedef {{ by: string, kind: 'reroll' | 'set', rerolls: number }} PlotDieState
 * @param {unknown} raw
 * @returns {PlotDieState | null}
 */
export function normalizePlotState(raw) {
  const s = /** @type {any} */ (raw);
  if (!s || typeof s !== 'object' || typeof s.by !== 'string') return null;
  return { by: s.by, kind: s.kind === 'set' ? 'set' : 'reroll', rerolls: Number.isInteger(s.rerolls) && s.rerolls > 0 ? s.rerolls : 0 };
}

/** Is a distance inside a range? An unknown distance is not. @param {number | null | undefined} distance @param {number} range */
export const withinRange = (distance, range) => typeof distance === 'number' && Number.isFinite(distance) && distance <= range;

/** Two tokens are on the same side when their dispositions match and are not neutral. @param {number | undefined} a @param {number | undefined} b */
export const sameSide = (a, b) => a !== undefined && b !== undefined && a === b && a !== 0;
