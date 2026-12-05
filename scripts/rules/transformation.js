// @ts-check
/**
 * Transformation (Soulcasting) facts as pure functions (Handbook pp. 233-236). No Foundry globals.
 */
/** The surge power key of Transformation. */
export const TRANSFORMATION = 'trs';

/** Days Bloodcasting takes off one injury's recovery time (Handbook p. 234). */
export const BLOODCASTING_DAYS = 5;

/** Investiture Expansive Transmuter takes off Soulcasting non-living material, and the least it can cost (Handbook p. 235). */
export const EXPANSIVE_CUT = 2;
export const EXPANSIVE_FLOOR = 1;

/** `system.id` values the surge's own Soulcasting action may carry. */
export const SOULCAST_ACTION_IDS = Object.freeze(['transformation', 'soulcasting', 'soulcast']);

/**
 * Is this the Transformation surge's own Soulcasting action (not one of its talents)?
 * @param {{ id?: string, power?: string, type?: string } | null | undefined} item
 */
export const isSoulcastAction = (item) => !!item && ((!!item.id && SOULCAST_ACTION_IDS.includes(item.id)) || (item.power === TRANSFORMATION && item.type === 'action'));

/**
 * The injuries Bloodcasting can shorten: temporary ones with time left to take off.
 * @param {Array<{ kind: string, remaining: number | null }>} injuries
 */
export const shortenable = (injuries) => injuries.filter((injury) => injury.kind === 'temporary' && typeof injury.remaining === 'number' && injury.remaining > 0);

/**
 * Does damage bring a character to 0 health from a Living Soulcasting hit? Healing never does.
 * @param {{ health: number, healing: boolean, marked: boolean }} state The health after the damage, whether it was healing, and whether the attack was a Living Soulcasting one.
 */
export const livingSoulcastKills = ({ health, healing, marked }) => marked && !healing && health <= 0;
