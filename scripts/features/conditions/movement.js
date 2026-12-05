// @ts-check
/**
 * Movement conditions (Handbook pp. 294-295): Immobilized, Restrained, Slowed, Prone.
 *
 * - Immobilized and Restrained set every movement rate to 0 and block dragging the token. A GM is never blocked (that is
 *   the override: the GM can always move a token) but gets a notice. A player's drag is cancelled with a warning.
 * - Slowed halves the rates (computed from the current base and refreshed by core/status-sync.js).
 * - Restrained gives disadvantage on all tests; the roll dialog has a switch to turn it off for an escape test.
 *   Rolls without the dialog (fast-forward) cannot offer the switch.
 * - Prone applies Slowed while it lasts (a managed Slowed status), gives advantage to melee attacks against the
 *   character, and at the start of the character's turn posts a card with a Stand up button. Standing up removes Prone
 *   and takes 5 feet off the walking rate until the start of the character's next turn.
 */
import { registerCardAction, postCard } from '../../core/condition-cards.js';
import { applyEffect } from '../../core/effects.js';
import { removeCondition } from '../../core/conditions.js';
import { ignoresCondition } from '../../core/condition-ignore.js';
import { getPhaseInfo, ownTurnPosition } from '../../core/timing.js';
import { expiryAtNextTurnStart } from '../../rules/duration.js';
import { baseRates, halveMovementChanges, standUpChanges, zeroMovementChanges } from '../../rules/movement.js';
import { isMeleeAttack } from '../../rules/condition-rolls.js';

/** @param {string} key */
const t = (key) => game.i18n.localize(key);

/**
 * Handler for `preMoveToken`: cancels a player's drag, lets a GM through with a notice.
 * @param {any} ctx
 * @param {string} messageKey
 */
function blockMovement(ctx, messageKey) {
  const user = game.users.get(ctx.userId);
  const name = ctx.actor?.name ?? '';
  if (user?.isGM) {
    ui.notifications.info(game.i18n.format('SARGAS_CA.Conditions.Movement.GMOverride', { name, condition: t(messageKey) }));
    return undefined;
  }
  ui.notifications.warn(game.i18n.format('SARGAS_CA.Conditions.Movement.Blocked', { name, condition: t(messageKey) }));
  return false;
}

/** @type {import('../../rules/feature-descriptor.js').FeatureDescriptor} */
export const immobilized = {
  id: 'condition.immobilized',
  group: 'conditions',
  match: { status: 'immobilized' },
  defaultMode: 'auto',
  effects: () => [{ key: 'zero', name: t('SARGAS_CA.Conditions.Movement.Immobilized'), changes: zeroMovementChanges() }],
  hooks: { preMoveToken: (ctx) => blockMovement(ctx, 'SARGAS_CA.Conditions.Movement.Immobilized') },
};

/** @type {import('../../rules/feature-descriptor.js').FeatureDescriptor} */
export const restrained = {
  id: 'condition.restrained',
  group: 'conditions',
  match: { status: 'restrained' },
  defaultMode: 'auto',
  effects: () => [{ key: 'zero', name: t('SARGAS_CA.Conditions.Movement.Restrained'), changes: zeroMovementChanges() }],
  rollMods: () => ({ disadvantage: true, label: t('SARGAS_CA.Conditions.Movement.Restrained'), optional: { id: 'restrained-escape', label: t('SARGAS_CA.Conditions.Movement.EscapeTest') } }),
  hooks: { preMoveToken: (ctx) => blockMovement(ctx, 'SARGAS_CA.Conditions.Movement.Restrained') },
};

/** @type {import('../../rules/feature-descriptor.js').FeatureDescriptor} */
export const slowed = {
  id: 'condition.slowed',
  group: 'conditions',
  match: { status: 'slowed' },
  defaultMode: 'auto',
  // A character who ignores Slowed (Relayform) gets no halving; the status itself stays.
  effects: (ctx) => (ignoresCondition(ctx.actor, 'slowed') ? [] : [{ key: 'halve', name: t('SARGAS_CA.Conditions.Movement.Slowed'), changes: halveMovementChanges(baseRates(ctx.actor)) }]),
};

/**
 * Stands the actor up: removes Prone and applies the walking-rate penalty until their next turn starts (in combat).
 * @param {any} actor
 */
export async function standUp(actor) {
  const rate = baseRates(actor).walk;
  await removeCondition(actor, 'prone');
  const combat = game.combat;
  if (!combat?.started) return;
  const { round } = getPhaseInfo(combat);
  await applyEffect(actor, {
    feature: 'condition.prone',
    origin: 'standUp',
    key: 'standUp',
    name: t('SARGAS_CA.Conditions.Movement.StandUpPenalty'),
    changes: standUpChanges(rate),
    expires: expiryAtNextTurnStart({ round, ownTurn: ownTurnPosition(combat, actor) }),
  });
}

registerCardAction('condition.prone.standUp', ({ actor }) => standUp(actor));

/** @type {import('../../rules/feature-descriptor.js').FeatureDescriptor} */
export const prone = {
  id: 'condition.prone',
  group: 'conditions',
  match: { status: 'prone' },
  defaultMode: 'auto',
  // Prone counts as Slowed: a managed status that the Slowed feature then reacts to.
  effects: () => [{ key: 'slowed', name: t('SARGAS_CA.Conditions.Movement.SlowedByProne'), statuses: ['slowed'], changes: [] }],
  targetRollMods: (ctx) => (ctx.isAttack && isMeleeAttack(ctx.item) ? { advantage: true, label: t('SARGAS_CA.Conditions.Movement.ProneTarget') } : null),
  hooks: {
    turnStart(ctx) {
      void postCard({
        actor: ctx.actor,
        title: game.i18n.format('SARGAS_CA.Conditions.Movement.ProneTitle', { name: ctx.actor.name }),
        summary: t('SARGAS_CA.Conditions.Movement.ProneSummary'),
        buttons: [{ action: 'condition.prone.standUp', label: t('SARGAS_CA.Conditions.Movement.StandUp') }],
      });
    },
  },
};
