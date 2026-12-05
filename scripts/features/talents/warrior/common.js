// @ts-check
/** Helpers the Warrior talents share. */
import { matchFor } from '../../../data/handbook-ids.js';

export { skillRank, t } from '../shared.js';

/** Is the card's item the talent's own action? @param {any} item @param {string} key Handbook key, for example `talent.wits-end`. */
export const isTalentItem = (item, key) => item?.system?.id === matchFor(key).id;

/** The key the once-per-result sets use. @param {any} ctx @param {string} talent @param {boolean} [perTarget] */
export const answerKey = (ctx, talent, perTarget = false) => ({ messageId: ctx.message?.id, targetUuid: perTarget ? ctx.target?.uuid : '', stanceId: talent });
