// @ts-check
/**
 * Determined (Handbook p. 293): on a failed test, the roll card offers "Add Opportunity (Determined)"; using it marks
 * the Opportunity on the card and removes the condition. The button is the choice, so Auto and Prompt behave alike.
 * See rules/determined.js for what "failed" can mean here.
 */
import { MODULE_HOOKS, SYSTEM_ID } from '../../constants.js';
import { isAlly, sceneActors } from '../../core/allies.js';
import { addMessageNote } from '../../core/chat-notes.js';
import { removeCondition } from '../../core/conditions.js';
import { offersDetermined, testOutcome } from '../../rules/determined.js';
import { warn } from '../../core/log.js';

/** @param {any} message */
const d20Roll = (message) => Array.from(message.rolls ?? []).find((/** @type {any} */ roll) => roll.terms?.[0]?.faces === 20);

/** @type {import('../../rules/feature-descriptor.js').FeatureDescriptor} */
export const determined = {
  id: 'condition.determined',
  group: 'conditions',
  match: { status: 'determined' },
  defaultMode: 'prompt',
  hooks: {
    renderChatMessage(ctx) {
      const { actor, message, html } = ctx;
      const roll = message && d20Roll(message);
      if (!roll || !actor?.testUserPermission(game.user, 'OWNER')) return;
      if (message.getFlag('sargas-cosmere-automations', 'notes')?.determined) return;
      const targets = message.getFlag(SYSTEM_ID, 'message.targets');
      if (!offersDetermined(testOutcome({ total: roll.total ?? 0, targets }))) return;

      const content = html.querySelector('.message-content') ?? html;
      if (content.querySelector('.sargas-ca-determined')) return;
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'sargas-ca-determined';
      button.textContent = game.i18n.localize('SARGAS_CA.Conditions.Determined.Button');
      button.addEventListener('click', async (event) => {
        event.preventDefault();
        button.disabled = true;
        try {
          await addMessageNote(message, 'determined', { key: 'SARGAS_CA.Conditions.Determined.Marked', icon: 'cosmere-icon opportunity' });
          await removeCondition(actor, 'determined');
          Hooks.callAll(MODULE_HOOKS.determinedUsed, { user: actor, message, candidates: sceneActors().filter((other) => isAlly(actor, other)) });
        } catch (err) {
          warn('Could not use Determined', err);
          button.disabled = false;
        }
      });
      content.append(button);
    },
  },
};
