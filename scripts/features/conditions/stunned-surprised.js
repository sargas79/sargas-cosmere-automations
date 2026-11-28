// @ts-check
/**
 * Stunned and Surprised (Handbook p. 295). The system does not track actions or reactions, so these inform and warn;
 * they do not enforce (PLAN.md, R6).
 *
 * - Stunned: a notice card at the start of the character's turn (fewer actions, no reaction); using a reaction warns.
 * - Surprised: the same notices; the character cannot be switched to a fast turn in the combat tracker; the condition
 *   is removed after the character's next turn.
 */
import { MODULE_ID } from '../../constants.js';
import { postCard } from '../../core/condition-cards.js';
import { removeCondition } from '../../core/conditions.js';
import { run as relayRun } from '../../core/relay.js';
import { isReaction } from '../../rules/condition-rolls.js';
import { TURN_SEEN, endsAfterTurn, switchesToFast, unmarked } from '../../rules/surprised.js';

/** @param {string} key */
const t = (key) => game.i18n.localize(key);

/** @param {any} ctx @param {string} key */
function warnReaction(ctx, key) {
  if (isReaction(ctx.item)) ui.notifications.warn(game.i18n.format(key, { name: ctx.actor.name }));
}

/** @type {import('../../rules/feature-descriptor.js').FeatureDescriptor} */
export const stunned = {
  id: 'condition.stunned',
  group: 'conditions',
  match: { status: 'stunned' },
  defaultMode: 'auto',
  hooks: {
    turnStart(ctx) {
      void postCard({ actor: ctx.actor, title: game.i18n.format('SARGAS_CA.Conditions.Stunned.Title', { name: ctx.actor.name }), summary: t('SARGAS_CA.Conditions.Stunned.Summary') });
    },
    preUseItem(ctx) {
      warnReaction(ctx, 'SARGAS_CA.Conditions.Stunned.Reaction');
    },
  },
};

/** @type {import('../../rules/feature-descriptor.js').FeatureDescriptor} */
export const surprised = {
  id: 'condition.surprised',
  group: 'conditions',
  match: { status: 'surprised' },
  defaultMode: 'auto',
  hooks: {
    turnStart(ctx) {
      void postCard({ actor: ctx.actor, title: game.i18n.format('SARGAS_CA.Conditions.Surprised.Title', { name: ctx.actor.name }), summary: t('SARGAS_CA.Conditions.Surprised.Summary') });
      for (const effect of unmarked(ctx.matched)) {
        void relayRun('updateEffect', { effectUuid: effect.uuid, changes: { [`flags.${MODULE_ID}.${TURN_SEEN}`]: true } });
      }
    },
    turnEnd(ctx) {
      if (endsAfterTurn(ctx.matched)) void removeCondition(ctx.actor, 'surprised');
    },
    preUseItem(ctx) {
      warnReaction(ctx, 'SARGAS_CA.Conditions.Surprised.Reaction');
    },
    preUpdateCombatant(ctx) {
      if (!switchesToFast(ctx.changes)) return undefined;
      ui.notifications.warn(game.i18n.format('SARGAS_CA.Conditions.Surprised.NoFast', { name: ctx.actor.name }));
      return false;
    },
  },
};
