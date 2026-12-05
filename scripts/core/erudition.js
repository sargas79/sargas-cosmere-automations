// @ts-check
/**
 * Erudition (Scholar key talent): reading its picks and keeping its limits in step with the talents that widen it.
 *
 * The system already ships Erudition: the dialog, the picks (actor flags of the system scope, `talent.erudition.*`) and
 * functions that change how many picks there are and which skill groups are open (`cosmereRPG.utils.macros.talents.erudition`).
 * This module adds nothing to the picks themselves. It calls those functions so Deep Study, Mind and Body and Emotional
 * Intelligence widen the dialog, and it records what it already applied (the actor flag `erudition`) so running again
 * changes nothing.
 */
import { MODULE_HOOKS, MODULE_ID, SYSTEM_ID } from '../constants.js';
import { eruditionBonuses, planChangesAnything, planEruditionSync } from '../rules/scholar.js';
import { run as relayRun } from './relay.js';
import { error } from './log.js';

/** The system's Erudition functions, or null when this system version does not have them. */
export const eruditionApi = () => globalThis.cosmereRPG?.utils?.macros?.talents?.erudition ?? null;

/**
 * The actor's current picks, as the system stores them.
 * @param {any} actor
 * @returns {{ skills: string[], expertises: Array<{ type?: string, id?: string }> }}
 */
export function currentPicks(actor) {
  const skills = actor?.getFlag?.(SYSTEM_ID, 'talent.erudition.skills.selected');
  const expertises = actor?.getFlag?.(SYSTEM_ID, 'talent.erudition.expertises.selected');
  return {
    skills: Array.isArray(skills) ? skills.map(String) : [],
    expertises: Array.isArray(expertises) ? expertises.map((/** @type {any} */ e) => ({ type: e?.type, id: e?.id })) : [],
  };
}

/** The picks as plain JSON, for a prompt card. @param {any} actor */
export const snapshotPicks = (actor) => JSON.parse(JSON.stringify(currentPicks(actor)));

/**
 * Brings Erudition's pick counts and open skill groups in line with the widening talents the actor owns (and that are on).
 * @param {any} actor
 * @param {{ deepStudy?: boolean, mindAndBody?: boolean, emotionalIntelligence?: boolean }} owned Which of those talents apply to the actor now.
 * @returns {Promise<boolean>} Whether anything was changed.
 */
export async function syncErudition(actor, owned) {
  const api = eruditionApi();
  if (!api || !actor?.isOwner) return false;
  const desired = eruditionBonuses(owned);
  const plan = planEruditionSync(desired, actor.getFlag?.(MODULE_ID, 'erudition'));
  if (!planChangesAnything(plan)) return false;
  if (plan.skills !== 0) await api.modifySkillsCount(actor, plan.skills);
  if (plan.expertises !== 0) await api.modifyExpertisesCount(actor, plan.expertises);
  for (const group of plan.addGroups) await api.addSkillsAttributeGroup(actor, group);
  for (const group of plan.removeGroups) await api.removeSkillsAttributeGroup(actor, group);
  await relayRun('setFlag', { uuid: actor.uuid, scope: MODULE_ID, key: 'erudition', value: desired });
  return true;
}

/** Runs the sync and never throws. @param {any} actor @param {Parameters<typeof syncErudition>[1]} owned */
export function syncSafely(actor, owned) {
  return syncErudition(actor, owned).catch((err) => error('Could not sync the Erudition limits', err));
}

/**
 * Syncs the characters this user owns once the world is ready, and again when a widening talent is switched on or off. Call once from the `init` hook.
 * @param {(actor: any) => Parameters<typeof syncErudition>[1] | null} ownedOf The widening talents that apply to an actor, or null when it has no Erudition.
 */
export function initErudition(ownedOf) {
  const syncAll = () => {
    for (const actor of game.actors ?? []) {
      const owned = actor.type === 'character' && actor.isOwner ? ownedOf(actor) : null;
      if (owned) void syncSafely(actor, owned);
    }
  };
  Hooks.once('ready', syncAll);
  // Switching one of the widening talents on or off changes what applies.
  Hooks.on(MODULE_HOOKS.modeChanged, (/** @type {string} */ featureId) => {
    if (['talent.deep-study', 'talent.mind-and-body', 'talent.emotional-intelligence'].includes(featureId)) syncAll();
  });
}
