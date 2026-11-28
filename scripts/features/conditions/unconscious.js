// @ts-check
/**
 * Unconscious (Handbook pp. 295):
 * - At 0 health after damage the character falls Unconscious (prompt by default). Gaining the condition by any route
 *   also makes the character Prone, forces a slow turn, and sets movement to 0.
 * - A player character gets a "Regain consciousness" card at the end of each of their turns (at 0 health it also restores
 *   1 health) and after being healed to 1 or more. An adversary healed to 1 or more wakes (prompt by default).
 *
 * Healing is noticed when it goes through the system's damage application (including healing instances). Health restored
 * by writing the resource directly (for example some item effects) is not noticed; remove the condition by hand then.
 */
import { SYSTEM_ID } from '../../constants.js';
import { registerPromptHandler } from '../../core/prompt.js';
import { registerCardAction, postCard } from '../../core/condition-cards.js';
import { applyCondition, removeCondition } from '../../core/conditions.js';
import { run as relayRun } from '../../core/relay.js';
import { switchesToFast } from '../../rules/surprised.js';
import { zeroMovementChanges } from '../../rules/movement.js';
import { afterHealing, fallsUnconscious, healthOnWaking, isHealing } from '../../rules/unconscious.js';

/** @param {string} key */
const t = (key) => game.i18n.localize(key);
/** @param {any} actor */
const health = (actor) => actor.system?.resources?.hea?.value ?? 0;
/** @param {any} actor */
const isDown = (actor) => !!actor.statuses?.has('unconscious');

/** Wakes an actor: removes the condition and, at 0 health, restores 1. @param {any} actor */
async function wake(actor) {
  const target = healthOnWaking(health(actor));
  await removeCondition(actor, 'unconscious');
  if (target !== null) await relayRun('updateActor', { actorUuid: actor.uuid, changes: { 'system.resources.hea.value': target } });
}

registerPromptHandler('condition.unconscious.fall', {
  async apply({ actor }) {
    await applyCondition(actor, 'unconscious');
  },
  async undo({ actor }) {
    await removeCondition(actor, 'unconscious');
    await removeCondition(actor, 'prone');
  },
});

registerPromptHandler('condition.unconscious.wake', {
  async apply({ actor }) {
    await removeCondition(actor, 'unconscious');
  },
  async undo({ actor }) {
    await applyCondition(actor, 'unconscious');
  },
});

registerCardAction('condition.unconscious.regain', ({ actor }) => wake(actor));

/** @param {any} actor */
function offerRegain(actor) {
  return postCard({
    actor,
    title: game.i18n.format('SARGAS_CA.Conditions.Unconscious.RegainTitle', { name: actor.name }),
    summary: t('SARGAS_CA.Conditions.Unconscious.RegainSummary'),
    buttons: [{ action: 'condition.unconscious.regain', label: t('SARGAS_CA.Conditions.Unconscious.Regain') }],
  });
}

/** @type {import('../../rules/feature-descriptor.js').FeatureDescriptor} */
export const unconscious = {
  id: 'condition.unconscious',
  group: 'conditions',
  // No match: damage reaches actors that are not Unconscious yet. The handlers check the status themselves.
  defaultMode: 'prompt',
  effects: (ctx) => (isDown(ctx.actor) ? [{ key: 'zero', name: t('SARGAS_CA.Conditions.Unconscious.Movement'), changes: zeroMovementChanges() }] : []),
  hooks: {
    applyDamage(ctx) {
      const actor = ctx.actor;
      if (fallsUnconscious({ health: health(actor), alreadyUnconscious: isDown(actor) }) && !isHealing(ctx.damage)) {
        void ctx.prompt({
          title: game.i18n.format('SARGAS_CA.Conditions.Unconscious.FallTitle', { name: actor.name }),
          summary: t('SARGAS_CA.Conditions.Unconscious.FallSummary'),
          handler: 'condition.unconscious.fall',
          data: {},
        });
        return;
      }
      if (!isHealing(ctx.damage)) return;
      const next = afterHealing({ type: actor.type, health: health(actor), unconscious: isDown(actor) });
      if (next === 'offer') void offerRegain(actor);
      else if (next === 'wake') {
        void ctx.prompt({
          title: game.i18n.format('SARGAS_CA.Conditions.Unconscious.WakeTitle', { name: actor.name }),
          summary: t('SARGAS_CA.Conditions.Unconscious.WakeSummary'),
          handler: 'condition.unconscious.wake',
          data: {},
        });
      }
    },
    // The condition arrived (from the damage prompt, the HUD or anywhere else): the consequences follow.
    statusApplied(ctx) {
      if (ctx.status !== 'unconscious') return;
      const actor = ctx.actor;
      const combatant = game.combat?.combatants?.find((/** @type {any} */ c) => c.actor === actor);
      if (combatant && combatant.turnSpeed === 'fast') void combatant.setFlag(SYSTEM_ID, 'turnSpeed', 'slow');
      void applyCondition(actor, 'prone');
    },
    preUpdateCombatant(ctx) {
      if (!isDown(ctx.actor) || !switchesToFast(ctx.changes)) return undefined;
      ui.notifications.warn(game.i18n.format('SARGAS_CA.Conditions.Unconscious.NoFast', { name: ctx.actor.name }));
      return false;
    },
    turnEnd(ctx) {
      if (isDown(ctx.actor) && ctx.actor.type === 'character') void offerRegain(ctx.actor);
    },
  },
};
