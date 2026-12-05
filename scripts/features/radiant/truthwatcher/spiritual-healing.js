// @ts-check
/**
 * Spiritual Healing (Truthwatcher, Handbook p. 186). The four Ideals and the shared bond talents (Invested, Deepened Bond, Take Squire,
 * Wound Regeneration) are handled by features/radiant/core; Third Ideal and Fourth Ideal are manual (see the README).
 *
 * When a heal card made by the character's own item is drawn, a prompt offers to pay 2 Investiture and give each target half the heal
 * (rounded up) as focus instead. The card's health is then left unapplied by hand: the prompt says so and a note goes on the card. The
 * Investiture comes off through `chargeUnlessConsumed`, so an action that already took Investiture is not charged twice.
 */
import { MODULE_ID, SYSTEM_ID } from '../../../constants.js';
import { addMessageNote } from '../../../core/chat-notes.js';
import { currentFocus, giveFocus } from '../../../core/focus.js';
import { chargeUnlessConsumed, currentInvestiture, refundInvestiture, useRecord } from '../../../core/investiture.js';
import { registerPromptHandler } from '../../../core/prompt.js';
import { run as relayRun } from '../../../core/relay.js';
import { matchFor } from '../../../data/handbook-ids.js';
import { PATHS } from '../../../rules/paths.js';
import { firstTime } from '../../../rules/stances.js';
import { SPIRITUAL_COST, healTotal, spiritualFocus } from '../../../rules/truthwatcher.js';
import { isHealingCard } from '../../../rules/scholar.js';
import { isMine, targetedActors } from '../../talents/scholar/common.js';
import { t } from '../../talents/shared.js';

/** Cards already offered. @type {Set<string>} */
const offered = new Set();

/**
 * Who the heal goes to: the targets stored on the card, else the user's targets, else the healer.
 * @param {any} message @param {any} actor
 * @returns {string[]} Actor uuids.
 */
export function healTargets(message, actor) {
  const stored = /** @type {Array<{ uuid?: string }>} */ (message?.getFlag?.(SYSTEM_ID, 'message.targets') ?? []).map((entry) => entry?.uuid).filter((uuid) => typeof uuid === 'string');
  if (stored.length) return [...new Set(/** @type {string[]} */ (stored))];
  const targeted = targetedActors().map((other) => other.uuid);
  return targeted.length ? targeted : [actor.uuid];
}

/** Prompt handler of `talent.spiritual-healing.focus`. */
export const spiritualHandler = {
  async apply({ actor, data }) {
    const message = await fromUuid(data.messageUuid);
    if (!message) throw new Error('the heal card is gone');
    const amount = spiritualFocus(healTotal(message.damageRolls));
    if (amount < 1) throw new Error(t('SARGAS_CA.Talents.SpiritualHealing.NoHealing'));
    const paid = await chargeUnlessConsumed(actor, message.itemSource ?? null, data.use, SPIRITUAL_COST);
    if (!paid.ok) throw new Error(t('SARGAS_CA.Talents.SpiritualHealing.NoInvestiture', { name: actor.name, cost: SPIRITUAL_COST }));
    /** @type {Array<{ uuid: string, gained: number }>} */
    const gains = [];
    for (const uuid of data.targetUuids) {
      const target = await fromUuid(uuid);
      if (!target) continue;
      const { gained } = await giveFocus(target, amount, { source: actor });
      gains.push({ uuid, gained });
    }
    await addMessageNote(message, 'spiritual-healing', { key: 'SARGAS_CA.Talents.SpiritualHealing.Note', params: { name: actor.name, amount }, icon: 'fa-solid fa-hand-holding-heart' });
    return { charged: paid.charged, gains };
  },
  async undo({ actor, data, undoData }) {
    for (const { uuid, gained } of undoData?.gains ?? []) {
      const target = await fromUuid(uuid);
      if (target && gained > 0) await relayRun('updateActor', { actorUuid: target.uuid, changes: { [PATHS.resourceValue('foc')]: Math.max(0, currentFocus(target) - gained) } });
    }
    if (undoData?.charged > 0) await refundInvestiture(actor, undoData.charged);
    const message = await fromUuid(data.messageUuid);
    if (message) await relayRun('setFlag', { uuid: message.uuid, scope: MODULE_ID, key: 'notes.spiritual-healing', value: null });
  },
};

registerPromptHandler('talent.spiritual-healing.focus', spiritualHandler);

/** @type {import('../../../rules/feature-descriptor.js').FeatureDescriptor} */
export const spiritualHealing = {
  id: 'talent.spiritual-healing',
  group: 'radiant.truthwatcher',
  match: matchFor('talent.spiritual-healing'),
  defaultMode: 'prompt',
  hooks: {
    renderChatMessage(ctx) {
      const message = ctx.message;
      if (!isMine(message) || !isHealingCard(message.damageRolls)) return;
      const item = message.itemSource;
      if (!item || item.actor?.uuid !== ctx.actor.uuid || currentInvestiture(ctx.actor) < SPIRITUAL_COST) return;
      if (!firstTime(offered, { messageId: message.id, targetUuid: '', stanceId: 'spiritual-healing' })) return;
      void ctx.prompt({
        title: t('SARGAS_CA.Talents.SpiritualHealing.Title', { name: ctx.actor.name }),
        summary: t('SARGAS_CA.Talents.SpiritualHealing.Summary', { cost: SPIRITUAL_COST }),
        handler: 'talent.spiritual-healing.focus',
        data: { messageUuid: message.uuid, targetUuids: healTargets(message, ctx.actor), use: useRecord(item) },
      });
    },
  },
};
