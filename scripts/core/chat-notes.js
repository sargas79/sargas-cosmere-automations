// @ts-check
/**
 * Small persistent notes on chat cards: `flags.sargas-cosmere-automations.notes.<id> = { key, params? }`, drawn under the
 * card's content whenever it renders. The text is stored as a language key so every client shows its own language.
 */
import { MODULE_ID } from '../constants.js';
import { run as relayRun } from './relay.js';
import { error } from './log.js';

/**
 * Adds (or replaces) a note on a message. Works for any user who may use the relay.
 * @param {any} message
 * @param {string} id
 * @param {{ key: string, params?: Record<string, string | number>, icon?: string }} note
 */
export function addMessageNote(message, id, note) {
  return relayRun('setFlag', { uuid: message.uuid, scope: MODULE_ID, key: `notes.${id}`, value: note });
}

/** Draws the notes of a message. @param {any} message @param {HTMLElement} html */
function renderNotes(message, html) {
  try {
    const notes = message.getFlag?.(MODULE_ID, 'notes');
    if (!notes || typeof notes !== 'object') return;
    const target = html.querySelector('.message-content') ?? html;
    for (const [id, note] of Object.entries(/** @type {Record<string, any>} */ (notes))) {
      if (!note?.key || target.querySelector(`[data-sargas-note="${id}"]`)) continue;
      const div = document.createElement('div');
      div.className = 'sargas-ca-roll-note';
      div.dataset.sargasNote = id;
      if (note.icon) {
        const icon = document.createElement('span');
        icon.className = note.icon;
        div.append(icon, ' ');
      }
      div.append(game.i18n.format(note.key, note.params ?? {}));
      target.append(div);
    }
  } catch (err) {
    error('Could not draw the notes of a chat message', err);
  }
}

/** Call once from the `init` hook. */
export function initChatNotes() {
  Hooks.on('renderChatMessageHTML', renderNotes);
}
