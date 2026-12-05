// @ts-check
/**
 * Reading the active singer form of an actor. The rules are in rules/singer.js. A form is an action item; the system stores the active
 * one as the actor flag `flags.cosmere-rpg.mode.singer-form` and enables the effects of that form's items (the same mechanism as stances,
 * see core/stances.js).
 */
import { SYSTEM_ID } from '../constants.js';
import { FORM_MODALITY, activeFormId } from '../rules/singer.js';

/** The id of the form the actor is in, or null. @param {any} actor */
export function currentFormId(actor) {
  return activeFormId(actor?.getFlag?.(SYSTEM_ID, `mode.${FORM_MODALITY}`));
}

/** Is the actor in this form? @param {any} actor @param {string} formId */
export const isFormActive = (actor, formId) => currentFormId(actor) === formId;
