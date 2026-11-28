// @ts-check
/**
 * Stance rules as pure functions: which stance is active, whether a stance may be entered, and which managed effect
 * changes the stance's own item already provides. No Foundry globals.
 *
 * How the system handles stances (cosmere-rpg 3.1.2, `documents/actor.ts` `setMode`/`clearMode`, `documents/item.ts` `use`):
 * - The active stance is the actor flag `flags.cosmere-rpg.mode.stance`, which holds the `system.id` of the stance.
 * - Using a stance action calls `setMode('stance', id)`. That enables every transferred effect on an item whose
 *   modality is `stance` and whose `system.id` equals the new mode, and disables the effects of the other stance items.
 *   The talent and the action it grants share that id, so effects on either are switched together.
 * - The End Stance action calls `setMode('stance', 'end-stance')`: a mode no item has, so every stance effect is disabled.
 *   (`clearMode` compares the wrong id and leaves effects enabled, so this module ends stances the End Stance way.)
 */

/** The mode the system's End Stance action stores. */
export const END_STANCE_ID = 'end-stance';

/** The modality (and the flag key below `mode`) of stances. */
export const STANCE_MODALITY = 'stance';

/**
 * The id of the active stance, or null when none is active (no flag, or the End Stance marker).
 * @param {unknown} flagValue What `actor.getFlag('cosmere-rpg', 'mode.stance')` returned.
 * @returns {string | null}
 */
export function activeStanceId(flagValue) {
  return typeof flagValue === 'string' && flagValue && flagValue !== END_STANCE_ID ? flagValue : null;
}

/**
 * @typedef {{ key: string, mode?: number, value?: unknown }} ChangeLike
 * @typedef {{ transfer?: boolean, disabled?: boolean, changes?: ChangeLike[] }} EffectLike
 */

/**
 * The change keys the stance's own item effects provide while that stance is the active one. An effect counts when it
 * transfers to the actor: the system enables exactly those for the active mode, so their `disabled` flag is ignored
 * (it flips a moment after the mode changes and would make a managed copy flicker).
 * @param {EffectLike[]} effects Effects found on the stance item and the items it grants.
 * @returns {Set<string>}
 */
export function coveredKeys(effects) {
  const keys = new Set();
  for (const effect of effects) {
    if (effect?.transfer === false) continue;
    for (const entry of effect?.changes ?? []) {
      if (entry && typeof entry.key === 'string') keys.add(entry.key);
    }
  }
  return keys;
}

/**
 * Removes from managed effect specs every change the item already provides, and drops specs left with no change.
 * Specs that carry no changes at all (a status carrier, for example) are kept.
 * @template {{ changes?: ChangeLike[] }} S
 * @param {S[]} specs
 * @param {Set<string>} covered
 * @returns {S[]}
 */
export function dropCovered(specs, covered) {
  /** @type {S[]} */
  const kept = [];
  for (const spec of specs) {
    const changes = spec.changes;
    if (!Array.isArray(changes) || changes.length === 0) {
      kept.push(spec);
      continue;
    }
    const remaining = changes.filter((entry) => !covered.has(entry.key));
    if (remaining.length > 0) kept.push({ ...spec, changes: remaining });
  }
  return kept;
}

/**
 * May a stance be entered now?
 * - In combat: yes.
 * - Out of combat: only with Practiced Kata, and then it costs 1 focus, so there must be 1 focus to spend.
 * - The End Stance marker is always fine.
 * @param {{ inCombat: boolean, hasPracticedKata: boolean, focus: number, freeEntry?: boolean, stanceId?: string | null }} input
 * @returns {{ allowed: true, cost: number } | { allowed: false, reason: 'no-kata' | 'no-focus' }}
 */
export function checkStanceEntry({ inCombat, hasPracticedKata, focus, freeEntry = false, stanceId = null }) {
  if (stanceId === END_STANCE_ID) return { allowed: true, cost: 0 };
  if (inCombat) return { allowed: true, cost: 0 };
  if (!hasPracticedKata) return { allowed: false, reason: 'no-kata' };
  if (freeEntry) return { allowed: true, cost: 0 };
  if (!(focus >= 1)) return { allowed: false, reason: 'no-focus' };
  return { allowed: true, cost: 1 };
}

/**
 * Should Practiced Kata offer to enter Vigilant Stance when a scene starts?
 * @param {{ surprised: boolean, hasVigilantStance: boolean, activeStance: string | null }} input
 */
export function offerSceneStart({ surprised, hasVigilantStance, activeStance }) {
  return !surprised && hasVigilantStance && activeStance !== 'vigilant-stance';
}

/**
 * Escapes text for a chat message.
 * @param {string} text
 */
export function escapeHtml(text) {
  return String(text).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c] ?? c);
}

/** Skill ids (cosmere-rpg) the stance features care about. */
export const SKILLS = Object.freeze({ agility: 'agi', insight: 'ins', intimidation: 'inm', athletics: 'ath' });

/** Attribute ids of the Physical group: Strength and Speed. */
export const PHYSICAL_ATTRIBUTES = Object.freeze(['str', 'spd']);

/**
 * Bloodstance (Handbook pp. 119-121): the Opportunity range grows by 2 on attack tests and on physical tests.
 * @param {{ isAttack?: boolean, attributeId?: string | null }} test
 * @param {string} label
 * @returns {{ opportunity: number, label: string } | null}
 */
export function bloodstanceMod({ isAttack, attributeId }, label) {
  const physical = typeof attributeId === 'string' && PHYSICAL_ATTRIBUTES.includes(attributeId);
  return isAttack || physical ? { opportunity: 2, label } : null;
}

/**
 * Advantage on tests of one skill (Flamestance, Ironstance, Windstance).
 * @param {{ skillId?: string | null }} test
 * @param {string} skill
 * @param {string} label
 */
export function skillAdvantageMod({ skillId }, skill, label) {
  return skillId === skill ? { advantage: true, label } : null;
}

/**
 * Whether a stance trigger should run for an attack outcome, once per attack and target.
 * @param {Set<string>} seen Keys already handled (the caller owns the set).
 * @param {{ messageId?: string | null, targetUuid?: string | null, stanceId: string }} key
 * @returns {boolean} True the first time a key is seen.
 */
export function firstTime(seen, { messageId, targetUuid, stanceId }) {
  const key = `${stanceId}|${messageId ?? ''}|${targetUuid ?? ''}`;
  if (seen.has(key)) return false;
  seen.add(key);
  // Keep the set small: a long session produces many attacks.
  if (seen.size > 500) seen.delete(/** @type {string} */ (seen.values().next().value));
  return true;
}
