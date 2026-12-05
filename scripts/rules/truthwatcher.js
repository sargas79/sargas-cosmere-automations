// @ts-check
/**
 * Truthwatcher facts as pure functions (Handbook pp. 186-188). No Foundry globals.
 */

/** Investiture Spiritual Healing costs. */
export const SPIRITUAL_COST = 2;

/** Flag key (below the module scope) of the Alter Fortune pool. */
export const FORTUNE_POOL = 'alter-fortune';

/** The use key and scope of Glimpse the Future's once-per-round limit. */
export const GLIMPSE_USE = 'glimpse-the-future';

/**
 * The health a heal card gives: the totals of its heal rolls added up.
 * @param {Array<{ damageType?: string, total?: number }> | null | undefined} rolls
 */
export const healTotal = (rolls) => Array.from(rolls ?? []).reduce((sum, roll) => (roll?.damageType === 'heal' && Number.isFinite(roll.total) ? sum + Math.max(0, Math.trunc(/** @type {number} */ (roll.total))) : sum), 0);

/**
 * The focus Spiritual Healing gives in place of that health: half of it, rounded up.
 * @param {number} health
 */
export const spiritualFocus = (health) => Math.ceil(Math.max(0, Math.trunc(Number(health)) || 0) / 2);

/**
 * How many d20s Alter Fortune rolls: one, plus the character's tier.
 * @param {number} tier
 */
export const fortuneSize = (tier) => 1 + Math.max(0, Math.floor(Number(tier)) || 0);

/**
 * The dice of a test card Glimpse the Future could reroll.
 * @param {{ d20: boolean, plot: boolean }} dice Which of them the card shows.
 * @returns {Array<'d20' | 'plot'>}
 */
export const rerollable = ({ d20, plot }) => [...(d20 ? /** @type {const} */ (['d20']) : []), ...(plot ? /** @type {const} */ (['plot']) : [])];

/**
 * How many dice can be rerolled at most: as many as the Investiture and the card's dice allow.
 * @param {number} investiture
 * @param {number} dice
 */
export const rerollLimit = (investiture, dice) => Math.max(0, Math.min(Math.trunc(Number(investiture)) || 0, Math.trunc(Number(dice)) || 0));
