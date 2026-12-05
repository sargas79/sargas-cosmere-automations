// @ts-check
/**
 * Singer facts as pure functions (Handbook pp. 31-37). No Foundry globals.
 *
 * Forms are action items. The system keeps the active one in the actor flag `flags.cosmere-rpg.mode.singer-form` (the form's
 * `system.id`) and turns on the effects of that form's items only, so attribute, focus and deflect bonuses need nothing here. This
 * module adds the rules that are not effects, and gates each on the active form.
 */

/** The mode (flag key below `mode`) the system uses for singer forms. */
export const FORM_MODALITY = 'singer-form';

/** Every form id the Singer talents grant. */
export const FORM_IDS = Object.freeze([
  'dullform', 'mateform', 'artform', 'nimbleform', 'warform', 'workform', 'mediationform', 'scholarform',
  'direform', 'stormform', 'envoyform', 'relayform', 'decayform', 'nightform',
]);

/**
 * The id of the active form, or null when no form is recorded.
 * @param {unknown} flagValue What `actor.getFlag('cosmere-rpg', 'mode.singer-form')` returned.
 * @returns {string | null}
 */
export const activeFormId = (flagValue) => (typeof flagValue === 'string' && flagValue ? flagValue : null);

/** Skill ids the form rules read. */
export const FORM_SKILLS = Object.freeze({ crafting: 'cra', agility: 'agi', stealth: 'stl', thievery: 'thv' });

/** Skills Relayform's focus option applies to. */
export const RELAY_SKILLS = Object.freeze([FORM_SKILLS.agility, FORM_SKILLS.stealth, FORM_SKILLS.thievery]);

/** Focus Relayform's advantage costs. */
export const RELAY_COST = 1;

/** Cognitive defense bonus of Ambitious Mind. */
export const AMBITIOUS_DEFENSE = 2;

/**
 * Artform's advantage. Crafting tests always get it; any other test only when the player switches the entertaining option on in the roll dialog.
 * @param {{ skillId?: string | null }} test
 * @param {{ label: string, optionLabel: string }} text
 */
export function artformMod({ skillId }, { label, optionLabel }) {
  if (skillId === FORM_SKILLS.crafting) return { advantage: true, label };
  return { advantage: true, label, optional: { id: 'artform-entertain', label: optionLabel, defaultOff: true } };
}

/**
 * Relayform's focus advantage: offered (as a switch, off to start with) on Agility, Stealth and Thievery tests while the character has the focus.
 * @param {{ skillId?: string | null, isAttack?: boolean }} test
 * @param {number} focus
 * @param {{ label: string, optionLabel: string }} text
 */
export function relayMod({ skillId, isAttack }, focus, { label, optionLabel }) {
  if (isAttack || !skillId || !RELAY_SKILLS.includes(skillId) || !(focus >= RELAY_COST)) return null;
  return { advantage: true, label, optional: { id: 'relayform-focus', label: optionLabel, defaultOff: true } };
}

/** Id of the Nightform d20 pool and how many d20s it holds. */
export const NIGHT_POOL = 'nightform';
export const NIGHT_SIZE = 2;
