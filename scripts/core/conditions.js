// @ts-check
/**
 * Applying and removing conditions, with durations and bracket data.
 *
 *   applyCondition(actor, 'prone', { rounds: 1 })
 *   applyCondition(actor, 'afflicted', { data: { formula: '1d4', damageType: 'vital' }, untilEndOfNextTurn: true })
 *   removeCondition(actor, 'prone')
 *
 * A plain condition without duration or data is the system's own status effect. A condition with a duration, and
 * every Afflicted or Enhanced instance, is a module-managed effect that carries the status (so the icon and every
 * status check work), the expiry (rules/duration.js) and the bracket data in this module's flags. Exhausted keeps
 * using the system's stack count; it has no duration here.
 */
import { run as relayRun } from './relay.js';
import { adjustStatusStacks, applyEffect } from './effects.js';
import { getPhaseInfo, ownTurnPosition } from './timing.js';
import { expiryAfter, expiryAtNextTurnEnd, expiryAtSceneEnd } from '../rules/duration.js';
import { INSTANCE_CONDITIONS, normalizeConditionData } from '../rules/conditions.js';
import { managedMeta } from '../rules/effect-changes.js';

/** Feature id on the instance effects this file creates. Not a registered feature: they are removed with the condition. */
export const INSTANCE_FEATURE = 'conditions';

/**
 * @typedef {Object} ConditionOptions
 * @property {number} [rounds] Lasts until the same phase starts again this many rounds later.
 * @property {boolean} [untilEndOfNextTurn] Lasts until the end of the character's next turn.
 * @property {boolean} [untilSceneEnd] Lasts until the scene ends (the `sceneEnd` signal; no combat needed).
 * @property {Record<string, unknown>} [data] Bracket data: `{ formula, damageType }` (Afflicted), `{ attribute, bonus }` (Enhanced), `{ penalty }` (Exhausted).
 * @property {any} [combat] Defaults to the active combat.
 */

/** @param {string} status */
const statusConfig = (status) => CONFIG.statusEffects.find((/** @type {any} */ s) => s.id === status);

/** Effect name with its bracket and duration. @param {string} status @param {any} data @param {{ round: number, phase: string } | null} until */
function conditionName(status, data, until) {
  const i18n = game.i18n;
  let name = i18n.localize(statusConfig(status)?.name ?? status);
  if (status === 'afflicted' && data?.formula) name += ` [${data.formula} ${data.damageType}]`;
  if (status === 'enhanced' && data?.attribute) {
    const attribute = i18n.localize(CONFIG.COSMERE?.attributes?.[data.attribute]?.label ?? data.attribute);
    name += ` [${data.bonus > 0 ? '+' : ''}${data.bonus} ${attribute}]`;
  }
  if (until) name += ` (${i18n.format('SARGAS_CA.Conditions.Until', { round: until.round, phase: i18n.localize(`SARGAS_CA.Phase.${until.phase}`) })})`;
  return name;
}

/**
 * Applies a condition to an actor.
 * @param {any} actor
 * @param {string} status A status id such as `prone`.
 * @param {ConditionOptions} [options]
 * @returns {Promise<{ ok: boolean, action?: string, id?: string, error?: string }>}
 */
export async function applyCondition(actor, status, options = {}) {
  if (!actor || !statusConfig(status)) return { ok: false, error: 'unknown-status' };
  const checked = normalizeConditionData(status, options.data ?? {});
  if (!checked.ok) return { ok: false, error: checked.error };
  const data = checked.data;

  if (status === 'exhausted') {
    const result = await adjustStatusStacks(actor, 'exhausted', /** @type {number} */ (data?.penalty ?? 1));
    return { ok: result.ok, action: result.action, error: result.error };
  }

  const timed = !!(options.rounds || options.untilEndOfNextTurn);
  if (!timed && !options.untilSceneEnd && !INSTANCE_CONDITIONS.includes(status)) {
    if (actor.statuses?.has(status)) return { ok: true, action: 'unchanged' };
    const result = await relayRun('toggleStatus', { actorUuid: actor.uuid, statusId: status, active: true });
    return { ok: result.ok, action: 'created', error: result.error };
  }

  const combat = options.combat ?? game.combat;
  /** @type {import('../rules/duration.js').Expiry | null} */
  let expires = null;
  /** @type {{ round: number, phase: string } | null} */
  let until = null;
  if (options.untilSceneEnd) {
    expires = expiryAtSceneEnd();
  } else if (timed) {
    if (!combat?.started) {
      ui.notifications.warn('SARGAS_CA.Conditions.NoCombat', { localize: true });
    } else {
      const { round, phase } = getPhaseInfo(combat);
      if (options.untilEndOfNextTurn) {
        expires = expiryAtNextTurnEnd({ round, ownTurn: ownTurnPosition(combat, actor) });
      } else {
        expires = expiryAfter({ round, phase }, options.rounds);
        until = { round: expires.round, phase: /** @type {any} */ (expires).phase };
      }
    }
  }

  return applyEffect(actor, {
    feature: INSTANCE_FEATURE,
    origin: 'applied',
    key: `${status}-${foundry.utils.randomID(8)}`,
    name: conditionName(status, data, until),
    img: statusConfig(status)?.img,
    statuses: [status],
    expires,
    data: { ...(data ?? {}), rounds: options.rounds ?? null, untilEndOfNextTurn: !!options.untilEndOfNextTurn, untilSceneEnd: !!options.untilSceneEnd },
  });
}

/**
 * Removes every instance of a condition from an actor: the system status effect and this module's instances.
 * An effect from another source is deleted only when the current user may.
 * @param {any} actor
 * @param {string} status
 * @returns {Promise<number>} How many effects were removed.
 */
export async function removeCondition(actor, status) {
  let removed = 0;
  for (const effect of Array.from(actor?.effects ?? []).filter((/** @type {any} */ e) => e.statuses?.has(status))) {
    const e = /** @type {any} */ (effect);
    if (managedMeta(e.flags) || String(e.id).startsWith('cond')) {
      if ((await relayRun('deleteEffect', { effectUuid: e.uuid })).ok) removed++;
    } else if (e.canUserModify?.(game.user, 'delete')) {
      await e.delete();
      removed++;
    }
  }
  return removed;
}

/**
 * The bracket data stored on an actor's instances of a condition (Afflicted, Enhanced).
 * @param {any} actor
 * @param {string} status
 * @returns {Array<{ effect: any, data: any }>}
 */
export function conditionInstances(actor, status) {
  return Array.from(actor?.effects ?? [])
    .filter((/** @type {any} */ e) => e.statuses?.has(status) && !e.disabled)
    .map((/** @type {any} */ effect) => ({ effect, data: managedMeta(effect.flags)?.data ?? null }));
}

