// @ts-check
/**
 * Transportation facts as pure functions (Handbook pp. 237-239). No Foundry globals.
 */
import { withinRange } from './plot-die.js';

/** Investiture Realmic Step costs, normally and over a large body of water (Handbook p. 239). */
export const STEP_COST = 2;
export const STEP_COST_WATER = 1;

/** Investiture Shared Transportation charges for each extra passenger (Handbook p. 239). */
export const PASSENGER_COST = 1;

/** @param {boolean} overWater Is the Step made over a large body of water? */
export const stepCost = (overWater) => (overWater ? STEP_COST_WATER : STEP_COST);

/**
 * Is this d20 roll a Transportation test made to use a Transportation talent (Realmwalker's case)? The test is of the Transportation
 * skill when the roll says which skill it is; a talent item of the surge counts when it does not say.
 * @param {{ itemType?: string | null, power?: string | null, skillId?: string | null }} roll
 */
export const isTalentTransportRoll = ({ itemType, power, skillId }) => itemType === 'talent' && power === 'trp' && (!skillId || skillId === 'trp');

/**
 * Whether a chosen destination for Realmic Step is acceptable.
 * @param {{ distance: number | null, range: number, occupied: boolean }} spot
 * @returns {'ok' | 'far' | 'occupied'}
 */
export function destinationProblem({ distance, range, occupied }) {
  if (occupied) return 'occupied';
  return withinRange(distance, range) ? 'ok' : 'far';
}
