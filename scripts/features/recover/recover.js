// @ts-check
/**
 * Recover (Handbook p. 304): the roll can be split between health and focus.
 *
 * Where it hooks in (cosmere-rpg 3.1.2). The Recover action has a heal damage formula but applies nothing by itself:
 * `Item#use` rolls the recovery die into a chat card, and the card's apply buttons call `actor.applyDamage` with
 * healing damage, which can only restore health. The `preApplyDamage` hook is no use here because it receives only the
 * actor and the computed amount, not the item that caused it. The card button is the one place that knows both, and
 * the system calls `cosmere-rpg.chatMessageInteract(message, event)` before acting on it, cancelling when a handler
 * returns false. So this feature cancels the apply buttons of a Recover card and runs its own flow:
 *
 * 1. Total = the card's damage rolls times the button's multiplier.
 * 2. Mode Prompt: the split dialog (apps/recover-dialog.js), starting from health first. Mode Auto: the default split.
 * 3. Health goes in as healing damage through the relay (so other features, such as waking from Unconscious, still see
 *    it), focus as a resource update. A chat line summarises the split, and the card is marked so it applies only once.
 *
 * The healed character is the card's own actor: Recover targets oneself, whatever tokens are selected.
 */
import { MODULE_ID } from '../../constants.js';
import { askRecoverSplit } from '../../apps/recover-dialog.js';
import { consumeRecoveryBlock } from '../../core/recovery-block.js';
import { run as relayRun } from '../../core/relay.js';
import { matchFor } from '../../data/handbook-ids.js';
import { escapeHtml } from '../../rules/stances.js';
import { checkSplit, defaultSplit, missing, recoverTotal } from '../../rules/recover-split.js';
import { error } from '../../core/log.js';

const FLAG = 'recover';
const FOCUS_PATH = 'system.resources.foc.value';

/** Messages whose split is being worked out right now. @type {Set<string>} */
const inFlight = new Set();

/** @param {string} key @param {Record<string, string | number>} [data] */
const t = (key, data) => (data ? game.i18n.format(key, data) : game.i18n.localize(key));

/** @param {any} item */
export const isRecoverItem = (item) => item?.type === 'action' && item?.system?.id === matchFor('action.recover').id;

/**
 * The numbers the split works from.
 * @param {any} actor
 */
export function resourceLimits(actor) {
  const hea = actor.system.resources.hea;
  const foc = actor.system.resources.foc;
  return {
    healthValue: hea.value,
    focusValue: foc.value,
    healthMissing: missing(hea.value, hea.max?.value ?? hea.max),
    focusMissing: missing(foc.value, foc.max?.value ?? foc.max),
  };
}

/**
 * Writes the split to the actor.
 * @param {any} actor
 * @param {{ health: number, focus: number }} split
 */
async function applySplit(actor, { health, focus }) {
  if (health > 0) {
    const result = await relayRun('applyDamage', { actorUuid: actor.uuid, instances: [{ amount: health, type: 'heal' }], chatMessage: false });
    if (!result.ok) throw new Error(result.error ?? 'could not heal');
  }
  if (focus > 0) {
    const result = await relayRun('updateActor', { actorUuid: actor.uuid, changes: { [FOCUS_PATH]: actor.system.resources.foc.value + focus } });
    if (!result.ok) throw new Error(result.error ?? 'could not restore focus');
  }
}

/**
 * Runs the split for one Recover card. The pieces that touch Foundry can be replaced for tests.
 * @param {{ actor: any, message: any, total: number, mode: 'auto' | 'prompt' }} input
 * @param {{ ask?: typeof askRecoverSplit, apply?: typeof applySplit, announce?: (actor: any, text: string) => unknown, mark?: (message: any, value: unknown) => unknown }} [deps]
 * @returns {Promise<{ health: number, focus: number } | null>} What was applied, or null when nothing was.
 */
export async function runRecover({ actor, message, total, mode }, deps = {}) {
  const ask = deps.ask ?? askRecoverSplit;
  const apply = deps.apply ?? applySplit;
  const announce = deps.announce ?? ((/** @type {any} */ a, /** @type {string} */ text) => ChatMessage.create({ speaker: ChatMessage.getSpeaker({ actor: a }), content: `<p>${escapeHtml(text)}</p>` }));
  const mark = deps.mark ?? ((/** @type {any} */ m, /** @type {unknown} */ value) => relayRun('setFlag', { uuid: m.uuid, scope: MODULE_ID, key: FLAG, value }));

  // Decaying Touch: this recovery restores nothing, and the card is spent.
  if (await consumeRecoveryBlock(actor)) {
    await mark(message, { applied: true, health: 0, focus: 0, total });
    return { health: 0, focus: 0 };
  }

  const limits = resourceLimits(actor);
  const split = { total, healthMissing: limits.healthMissing, focusMissing: limits.focusMissing };
  const chosen = mode === 'auto' ? defaultSplit(split) : await ask({ actor, total, healthMissing: limits.healthMissing, focusMissing: limits.focusMissing });
  if (!chosen) return null;

  const checked = checkSplit(split, chosen);
  if (!checked.ok) {
    ui.notifications.error(t('SARGAS_CA.Recover.Invalid'));
    return null;
  }
  await apply(actor, checked);
  await mark(message, { applied: true, health: checked.health, focus: checked.focus, total });
  const text = t(checked.wasted > 0 ? 'SARGAS_CA.Recover.SummaryWasted' : 'SARGAS_CA.Recover.Summary', { name: actor.name, total, health: checked.health, focus: checked.focus, wasted: checked.wasted });
  await announce(actor, text);
  return { health: checked.health, focus: checked.focus };
}

/** Totals of the damage rolls on a card. @param {any} message @returns {number[]} */
function rollTotals(message) {
  const rolls = Array.from(message.damageRolls ?? message.rolls ?? []);
  return rolls.map((/** @type {any} */ roll) => roll.total);
}

/** @type {import('../../rules/feature-descriptor.js').FeatureDescriptor} */
export const recoverSplit = {
  id: 'recover.split',
  group: 'recover',
  match: matchFor('action.recover'),
  hookSubject: 'item',
  defaultMode: 'prompt',
  hooks: {
    // Cancels the system's apply buttons on a Recover card and runs the split instead.
    messageInteract(ctx) {
      const { message, event } = ctx;
      const button = /** @type {HTMLElement | undefined} */ (event?.currentTarget);
      if (!isRecoverItem(ctx.item) || button?.dataset?.action !== 'apply-damage') return undefined;

      if (message.getFlag?.(MODULE_ID, FLAG)?.applied) {
        ui.notifications.warn(t('SARGAS_CA.Recover.AlreadyApplied'));
        return false;
      }
      const id = message.id ?? message.uuid;
      if (inFlight.has(id)) return false;
      inFlight.add(id);
      const total = recoverTotal(rollTotals(message), Number(button.dataset.multiplier));
      runRecover({ actor: ctx.actor, message, total, mode: ctx.mode === 'auto' ? 'auto' : 'prompt' })
        .catch((err) => {
          error('Could not apply the Recover split', err);
          ui.notifications.error(t('SARGAS_CA.Recover.Failed'));
        })
        .finally(() => inFlight.delete(id));
      return false;
    },
  },
};
